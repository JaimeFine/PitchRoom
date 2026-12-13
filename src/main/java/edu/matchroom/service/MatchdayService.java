package edu.matchroom.service;

import edu.matchroom.model.MatchdayViews.*;
import edu.matchroom.web.ApiException;
import edu.matchroom.model.MatchdayCatalog;
import edu.matchroom.repository.MatchdayRepository;
import edu.matchroom.repository.MatchdayRepository.ReplayRow;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@ConditionalOnProperty(name = "matchroom.matchday-catalog")
public class MatchdayService {
    private static final List<String> PICKS = List.of("HOME", "DRAW", "AWAY");
    private static final int STAKE = 10;
    private static final int OPENING_POINTS = 100;
    private static final int MAX_WALLET_TRANSFER = 100_000;
    private record Starter(String id, String pick, String phase) {}
    private static final List<Starter> LEGACY_STARTERS = List.of(
        new Starter("2053550", "AWAY", "OPEN"),
        new Starter("2053551", "DRAW", "LOCKED")
    );
    private static final List<Starter> SIMULATION_STARTERS = List.of(
        new Starter("2053392", "AWAY", "OPEN"),
        new Starter("2053394", "HOME", "OPEN")
    );
    private record HistoricStarter(LedgerFixture fixture, String pick, BigDecimal odds, int home, int away) {}
    // Verified against prediction/data/league_56_matches.csv. Multipliers are illustrative, not bookmaker odds or model outputs.
    private static final Map<String, HistoricStarter> HISTORIC_STARTERS = Map.of(
        "2053384", history("2053384", "2021-10-03", "森索罗", "国际米兰", "Sassuolo", "Inter", "AWAY", "1.70", 1, 2),
        "2053377", history("2053377", "2021-10-03", "罗马", "恩波利", "Roma", "Empoli", "DRAW", "3.40", 2, 0),
        "2053379", history("2053379", "2021-10-03", "博洛尼亚", "拉齐奥", "Bologna", "Lazio", "AWAY", "2.20", 3, 0),
        "2053378", history("2053378", "2021-10-04", "亚特兰大", "AC米兰", "Atalanta", "AC Milan", "AWAY", "2.40", 2, 3)
    );
    private static HistoricStarter history(String id, String date, String homeTeam, String awayTeam, String homeAlias, String awayAlias,
            String pick, String odds, int home, int away) {
        return new HistoricStarter(new LedgerFixture(id, LocalDate.parse(date), homeTeam, awayTeam, homeAlias, awayAlias), pick, new BigDecimal(odds), home, away);
    }
    private final MatchdayRepository replays;
    private final MatchdayCatalog catalog;
    private final boolean starterPicks;
    MatchdayService(MatchdayRepository replays, MatchdayCatalog catalog,
                    @Value("${matchroom.starter-picks:false}") boolean starterPicks) {
        this.replays = replays;
        this.catalog = catalog;
        this.starterPicks = starterPicks;
    }

    @Transactional
    public Replay read(String owner, String id) {
        var match = catalog.get(id);
        initializePicks(owner);
        return readCurrent(owner, match);
    }

    private Replay readCurrent(String owner, MatchdayCatalog.Archived match) {
        var id = match.fixture().id();
        return replays.find(owner, catalog.identity(), id).map(row -> project(match, row))
            .orElseGet(() -> new Replay(id, "OPEN", null, null));
    }

    @Transactional
    public List<Replay> picks(String owner) {
        initializePicks(owner);
        return picksCurrent(owner);
    }

    @Transactional
    public Account account(String owner) {
        lockWallet(owner);
        initializePicks(owner);
        return accountCurrent(owner);
    }

    @Transactional
    public Account adjustWallet(String owner, String operation, int amount) {
        if (amount <= 0 || amount > MAX_WALLET_TRANSFER)
            throw ApiException.invalid("单次操作请输入 1 至 100,000 的整数积分。");
        int delta = switch (operation) {
            case "deposit" -> amount;
            case "withdraw" -> -amount;
            default -> throw ApiException.invalid("请选择充值或提现。");
        };
        lockWallet(owner);
        initializePicks(owner);
        if (delta < 0 && walletFor(owner, picksCurrent(owner)).available() < amount)
            throw new ApiException(HttpStatus.CONFLICT, "INSUFFICIENT_POINTS", "可用积分不足，已占用的积分不能提现。");
        replays.transfer(owner, catalog.identity(), delta);
        return accountCurrent(owner);
    }

    private void lockWallet(String owner) {
        // Wallet transfers and replay mutations share this lock, including across browser tabs.
        replays.lockWallet(owner, catalog.identity());
    }

    private Account accountCurrent(String owner) {
        var picks = picksCurrent(owner);
        var history = picks.stream().filter(p -> HISTORIC_STARTERS.containsKey(p.id()))
            .map(p -> HISTORIC_STARTERS.get(p.id()).fixture()).toList();
        return new Account(picks, walletFor(owner, picks), history);
    }

    private Wallet walletFor(String owner, List<Replay> picks) {
        int reserved = 0, realized = 0;
        for (var entry : picks) {
            if (entry.slip().net() == null) reserved += entry.slip().stake();
            else realized += entry.slip().net();
        }
        long transfers = replays.transfers(owner, catalog.identity());
        return new Wallet(OPENING_POINTS, OPENING_POINTS + transfers + realized - reserved, reserved, realized, STAKE);
    }

    private List<Replay> picksCurrent(String owner) {
        return replays.picks(owner, catalog.identity()).stream().map(row -> {
            var historic = HISTORIC_STARTERS.get(row.id());
            return historic != null && historicAllowed(historic)
                ? project(row.id(), historic.home(), historic.away(), row)
                : project(catalog.get(row.id()), row);
        }).toList();
    }

    @Transactional
    public Replay action(String owner, String id, String action, String pick) {
        var match = catalog.get(id);
        var fixture = match.fixture();
        lockWallet(owner);
        initializePicks(owner);
        switch (action) {
            case "pick" -> {
                int index = pick == null ? -1 : PICKS.indexOf(pick);
                if (index < 0) throw ApiException.invalid("请选择主胜、平局或客胜。");
                var current = readCurrent(owner, match);
                if (current.phase().equals("OPEN") && current.slip() == null && walletFor(owner, picksCurrent(owner)).available() < STAKE)
                    throw new ApiException(HttpStatus.CONFLICT, "INSUFFICIENT_POINTS", "可用积分不足，无法保存新的竞猜。");
                int saved = replays.saveOpenPick(owner, catalog.identity(), id, pick, fixture.odds().get(index));
                if (saved == 0) throw new ApiException(HttpStatus.FORBIDDEN, "BET_LOCKED", "本场比赛已经开球，无法修改竞猜。");
            }
            case "kickoff" -> replays.kickoff(owner, catalog.identity(), id);
            case "settle" -> {
                int updated = replays.settle(owner, catalog.identity(), id);
                if (updated == 0 && !readCurrent(owner, match).phase().equals("FINISHED"))
                    throw new ApiException(HttpStatus.CONFLICT, "KICKOFF_REQUIRED", "请先模拟开球，再揭晓比分。");
            }
            case "reset" -> {
                var current = readCurrent(owner, match);
                var net = current.slip() == null ? null : current.slip().net();
                if (net != null && net > 0 && walletFor(owner, picksCurrent(owner)).available() < net)
                    throw new ApiException(HttpStatus.CONFLICT, "INSUFFICIENT_POINTS", "本场获得的积分已有占用，余额不足以撤回结算。");
                replays.reset(owner, catalog.identity(), id);
            }
            default -> throw ApiException.invalid("无效的回放操作。");
        }
        return readCurrent(owner, match);
    }

    // The claim and rows commit together. Resetting a fixture does not remove the claim,
    // and a starter can never overwrite an existing pick or replay phase.
    private void initializePicks(String owner) {
        if (!starterPicks || !replays.claimStarterPicks(owner, catalog.identity())) return;

        var starters = catalog.simulationDay() == null ? LEGACY_STARTERS : SIMULATION_STARTERS;
        for (var starter : starters) {
            var fixture = catalog.fixtures().stream().filter(f -> f.id().equals(starter.id())).findFirst();
            if (fixture.isEmpty()) continue;
            var match = fixture.get();
            insertStarter(owner, starter.id(), starter.phase(), starter.pick(), match.odds().get(PICKS.indexOf(starter.pick())),
                catalog.simulationDay() == null ? match.date() : catalog.simulationDay());
        }
        for (var historic : HISTORIC_STARTERS.values()) {
            if (historicAllowed(historic)) {
                var fixture = historic.fixture();
                insertStarter(owner, fixture.id(), "FINISHED", historic.pick(), historic.odds(), fixture.date().minusDays(1));
            }
        }
    }

    private boolean historicAllowed(HistoricStarter starter) {
        return catalog.simulationDay() != null && catalog.simulation().path("seasonStartYear").asInt() == 2021
            && starter.fixture().date().isBefore(catalog.simulationDay());
    }

    private void insertStarter(String owner, String id, String phase, String pick, BigDecimal odds, LocalDate saved) {
        replays.insertStarter(owner, catalog.identity(), id, phase, pick, odds, saved.atStartOfDay().atOffset(ZoneOffset.UTC));
    }

    private Replay project(MatchdayCatalog.Archived match, ReplayRow row) {
        return project(match.fixture().id(), match.homeScore(), match.awayScore(), row);
    }

    private Replay project(String id, int home, int away, ReplayRow row) {
        var phase = row.phase();
        // Only settled records serialize scores. The archive is never an HTTP response.
        var outcome = home > away ? "HOME" : home < away ? "AWAY" : "DRAW";
        var result = phase.equals("FINISHED") ? new Result(home, away, outcome) : null;
        var pick = row.pick();
        Slip slip = null;
        if (pick != null) {
            var odds = row.odds();
            Boolean won = result == null ? null : result.outcome().equals(pick);
            Integer gross = won == null ? null : won ? odds.multiply(BigDecimal.valueOf(STAKE)).intValue() : 0;
            slip = new Slip(pick, odds, STAKE, row.savedAt().toInstant().toString(),
                won, gross, gross == null ? null : gross - STAKE);
        }
        return new Replay(id, phase, slip, result);
    }
}
