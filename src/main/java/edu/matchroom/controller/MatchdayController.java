package edu.matchroom.controller;

import edu.matchroom.model.MatchdayViews;
import edu.matchroom.web.ApiException;
import edu.matchroom.model.MatchdayCatalog;
import edu.matchroom.service.MatchdayService;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpSession;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/matchday")
@ConditionalOnProperty(name = "matchroom.matchday-catalog")
class MatchdayController {
    private final MatchdayCatalog catalog;
    private final MatchdayService service;
    MatchdayController(MatchdayCatalog catalog, MatchdayService service) { this.catalog = catalog; this.service = service; }
    record Board(List<MatchdayCatalog.Fixture> fixtures, JsonNode model, JsonNode simulation) {}
    record Action(String action, String pick) {}

    @GetMapping("/catalog") Board catalog() { return new Board(catalog.fixtures(), catalog.model(), catalog.simulation()); }
    @GetMapping("/analysis/{id}") JsonNode analysis(@PathVariable String id) { return catalog.get(id).analysis(); }
    @GetMapping("/account") ResponseEntity<MatchdayViews.Account> account(HttpSession session) {
        return privateView(service.account(player(session)));
    }
    @PostMapping(value = "/wallet", consumes = "application/json", headers = "X-Matchroom-Client=matchday")
    ResponseEntity<MatchdayViews.Account> wallet(@RequestBody JsonNode form, HttpSession session) {
        var amount = form.path("amount");
        if (!amount.isIntegralNumber() || !amount.canConvertToInt()) throw ApiException.invalid("请输入有效的整数积分。");
        return privateView(service.adjustWallet(player(session), form.path("operation").asText(), amount.intValue()));
    }
    @GetMapping("/replays") ResponseEntity<List<MatchdayViews.Replay>> picks(HttpSession session) {
        return privateView(service.picks(player(session)));
    }
    @GetMapping("/replays/{id}") ResponseEntity<MatchdayViews.Replay> read(@PathVariable String id, HttpSession session) {
        return privateView(service.read(player(session), id));
    }
    @PostMapping(value = "/replays/{id}", consumes = "application/json", headers = "X-Matchroom-Client=matchday")
    ResponseEntity<MatchdayViews.Replay> action(@PathVariable String id, @RequestBody Action form, HttpSession session) {
        if (form.action() == null) throw ApiException.invalid("请选择回放操作。");
        return privateView(service.action(player(session), id, form.action(), form.pick()));
    }
    private static <T> ResponseEntity<T> privateView(T value) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(value);
    }
    private static String player(HttpSession session) {
        synchronized (session) {
            var key = "matchroom.matchday.player";
            if (session.getAttribute(key) instanceof String id) return id;
            var id = UUID.randomUUID().toString();
            session.setAttribute(key, id);
            return id;
        }
    }
}
