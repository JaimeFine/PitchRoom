package edu.matchroom.controller;

import edu.matchroom.model.ReplayBetViews;
import edu.matchroom.service.ReplayBetService;

import jakarta.servlet.http.HttpSession;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class ReplayBetController {
    private final ReplayBetService bets;
    ReplayBetController(ReplayBetService bets) { this.bets = bets; }
    record BetRequest(String pick) {}

    @GetMapping("/betting/replay")
    ResponseEntity<ReplayBetViews.View> latest(HttpSession session) { return privateView(bets.latest(participant(session))); }

    @GetMapping("/matches/{id}/bet")
    ResponseEntity<ReplayBetViews.View> get(@PathVariable String id, HttpSession session) {
        return privateView(bets.get(id, participant(session)));
    }

    @PutMapping("/matches/{id}/bet")
    ResponseEntity<ReplayBetViews.View> put(@PathVariable String id, @RequestBody BetRequest body, HttpSession session) {
        return privateView(bets.put(id, participant(session), body.pick()));
    }

    private ResponseEntity<ReplayBetViews.View> privateView(ReplayBetViews.View view) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(view);
    }

    private String participant(HttpSession session) {
        synchronized (session) {
            String key = "matchroom.replay.participant";
            if (session.getAttribute(key) instanceof String id) return id;
            String id = UUID.randomUUID().toString();
            session.setAttribute(key, id);
            return id;
        }
    }
}
