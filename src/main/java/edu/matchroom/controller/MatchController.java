package edu.matchroom.controller;

import edu.matchroom.service.MatchService;

import jakarta.servlet.http.HttpSession;
import java.util.UUID;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class MatchController {
    private static final String PARTICIPANT = "matchroom.participant";
    private final MatchService service;

    MatchController(MatchService service) {
        this.service = service;
    }

    record Pick(String pick) {}

    @GetMapping("/football/matches/{id}/review")
    Object review(@PathVariable long id) {
        return service.review(id);
    }

    @GetMapping("/football/matches/{id}/substitutions/{eventIndex}")
    Object substitution(@PathVariable long id, @PathVariable int eventIndex) {
        return service.substitution(id, eventIndex);
    }

    @GetMapping("/predictions/fixtures")
    Object fixtures() {
        return service.fixtures();
    }

    @GetMapping("/matches/{id}/prediction")
    Object prediction(@PathVariable String id, HttpSession session) {
        return service.prediction(id, participant(session));
    }

    @PutMapping("/matches/{id}/prediction")
    Object submit(@PathVariable String id, @RequestBody Pick request, HttpSession session) {
        return service.submit(id, participant(session), request.pick());
    }

    private String participant(HttpSession session) {
        synchronized (session) {
            Object participant = session.getAttribute(PARTICIPANT);
            if (participant instanceof String id) {
                return id;
            }
            String id = UUID.randomUUID().toString();
            session.setAttribute(PARTICIPANT, id);
            return id;
        }
    }
}
