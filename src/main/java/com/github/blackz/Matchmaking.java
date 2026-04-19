package com.github.blackz;

import com.alibaba.fastjson2.JSON;
import com.github.blackz.db.AppHibernate;
import com.github.blackz.db.entity.UserFriends;
import com.github.blackz.jwt.JwtUtils;
import com.github.blackz.security.UserInformation;
import io.javalin.websocket.WsConfig;
import io.javalin.websocket.WsContext;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

public class Matchmaking {

    private static final Logger logger = LoggerFactory.getLogger(Matchmaking.class);
    private static final ConcurrentLinkedQueue<Exchange> queue = new ConcurrentLinkedQueue<>();
    private static final Map<String, WsContext> userConnections = new ConcurrentHashMap<>();
    private static final Map<WsContext, String> contextToUser = new ConcurrentHashMap<>();
    private static final Map<String, ActivePair> activePairs = new ConcurrentHashMap<>();

    public static void websocket(WsConfig ws) {
        ws.onConnect(ctx -> {
            ctx.enableAutomaticPings();
            UserInformation userInfo = getUserInfoFromContext(ctx);
            if (userInfo != null) {
                String userCode = userInfo.getUserCode();
                logger.info("User connected: {}", userCode);
                userConnections.put(userCode, ctx);
                contextToUser.put(ctx, userCode);
            }
        });
        ws.onClose(ctx -> {
            String userCode = contextToUser.remove(ctx);
            if (userCode != null) {
                userConnections.remove(userCode);
                removeFromActivePairs(userCode);
                logger.info("User disconnected: {}", userCode);
            }
            pairingAbort(ctx);
        });
        ws.onMessage(user -> {
            logger.info("Received message: {}", user.message());
            var message = user.messageAsClass(Message.class);
            switch (message.name()) {
                case "PAIRING_START" -> pairingStart(user);
                case "PAIRING_ABORT" -> pairingAbort(user);
                case "PAIRING_DONE" -> pairingDone(user);
                case "SDP_OFFER", "SDP_ANSWER", "SDP_ICE_CANDIDATE" -> {
                    var exchange = findExchange(user);
                    if (exchange != null && exchange.a != null && exchange.b != null) {
                        if (!isBlocked(exchange, user)) {
                            send(exchange.otherUser(user), message);
                        } else {
                            logger.warn("Message blocked due to block relationship");
                            sendForcedDisconnect(exchange);
                        }
                    } else {
                        logger.warn("Received SDP message from unpaired user");
                    }
                }
            }
        });
    }

    private static UserInformation getUserInfoFromContext(WsContext ctx) {
        try {
            String authorization = ctx.header("Authorization");
            if (authorization != null && authorization.startsWith("Bearer ")) {
                String token = authorization.substring("Bearer ".length());
                return parseToken(token);
            }
            String cookieAuth = ctx.cookie("Authorization");
            if (cookieAuth != null) {
                return parseToken(cookieAuth);
            }
        } catch (Exception e) {
            logger.warn("Failed to get user info from WebSocket context", e);
        }
        return null;
    }

    private static UserInformation parseToken(String token) {
        try {
            var claimsJws = io.jsonwebtoken.Jwts.parser()
                .verifyWith(io.jsonwebtoken.security.Keys.hmacShaKeyFor(
                    "019b39a8-de97-74e2-a40b-a6304d8a2edb".getBytes(java.nio.charset.StandardCharsets.UTF_8)))
                .build()
                .parseSignedClaims(token);
            return JSON.parseObject(claimsJws.getPayload().get("json").toString(), UserInformation.class);
        } catch (Exception e) {
            return null;
        }
    }

    private static String getUserCode(WsContext ctx) {
        return contextToUser.get(ctx);
    }

    private static boolean isBlocked(Exchange exchange, WsContext user) {
        String userCodeA = getUserCode(exchange.a);
        String userCodeB = getUserCode(exchange.b);

        if (userCodeA == null || userCodeB == null) {
            return false;
        }

        return isBlockedRelationship(userCodeA, userCodeB);
    }

    public static boolean isBlockedRelationship(String userCode1, String userCode2) {
        if (userCode1 == null || userCode2 == null) {
            return false;
        }

        String codeX = userCode1.compareTo(userCode2) < 0 ? userCode1 : userCode2;
        String codeY = userCode1.compareTo(userCode2) < 0 ? userCode2 : userCode1;

        UserFriends friendship = AppHibernate.fromTransaction(session ->
            session.createQuery(
                "select uf from UserFriends uf " +
                "where uf.userCodeX = :codeX and uf.userCodeY = :codeY",
                UserFriends.class
            )
            .setParameter("codeX", codeX)
            .setParameter("codeY", codeY)
            .getSingleResultOrNull()
        );

        if (friendship == null) {
            return false;
        }

        String xToY = friendship.getXToYState();
        String yToX = friendship.getYToXState();

        return "2".equals(xToY) || "2".equals(yToX);
    }

    private static String getPairKey(String userCode1, String userCode2) {
        if (userCode1 == null || userCode2 == null) {
            return null;
        }
        return userCode1.compareTo(userCode2) < 0 
            ? userCode1 + "_" + userCode2 
            : userCode2 + "_" + userCode1;
    }

    private static void addActivePair(Exchange exchange) {
        String codeA = getUserCode(exchange.a);
        String codeB = getUserCode(exchange.b);
        if (codeA != null && codeB != null) {
            String key = getPairKey(codeA, codeB);
            activePairs.put(key, new ActivePair(exchange.a, exchange.b, codeA, codeB));
            logger.info("Added active pair: {} <-> {}", codeA, codeB);
        }
    }

    private static void removeFromActivePairs(String userCode) {
        var keysToRemove = activePairs.entrySet().stream()
            .filter(e -> e.getValue().containsUser(userCode))
            .map(Map.Entry::getKey)
            .toList();
        
        for (String key : keysToRemove) {
            ActivePair pair = activePairs.remove(key);
            logger.info("Removed active pair: {} <-> {}", pair.userCodeA, pair.userCodeB);
        }
    }

    private static void sendForcedDisconnect(Exchange exchange) {
        send(exchange.a, new Message("FORCED_DISCONNECT"));
        send(exchange.b, new Message("FORCED_DISCONNECT"));
        logger.info("Sent FORCED_DISCONNECT to both users");
    }

    public static void disconnectUsers(String userCode1, String userCode2) {
        String key = getPairKey(userCode1, userCode2);
        if (key == null) {
            return;
        }

        ActivePair activePair = activePairs.get(key);
        if (activePair != null) {
            send(activePair.ctxA, new Message("FORCED_DISCONNECT"));
            send(activePair.ctxB, new Message("FORCED_DISCONNECT"));
            activePairs.remove(key);
            logger.info("Forced disconnect between {} and {}", userCode1, userCode2);
            return;
        }

        Exchange queuedExchange = findExchangeByUserCodesFromQueue(userCode1, userCode2);
        if (queuedExchange != null) {
            send(queuedExchange.a, new Message("FORCED_DISCONNECT"));
            send(queuedExchange.b, new Message("FORCED_DISCONNECT"));
            queue.remove(queuedExchange);
            logger.info("Forced disconnect (queued) between {} and {}", userCode1, userCode2);
        }
    }

    private static Exchange findExchangeByUserCodesFromQueue(String userCode1, String userCode2) {
        return queue.stream()
            .filter(ex -> {
                String codeA = getUserCode(ex.a);
                String codeB = getUserCode(ex.b);
                if (codeA == null || codeB == null) return false;
                return (codeA.equals(userCode1) && codeB.equals(userCode2)) ||
                       (codeA.equals(userCode2) && codeB.equals(userCode1));
            })
            .findFirst()
            .orElse(null);
    }

    private static Exchange findExchangeByUserCodes(String userCode1, String userCode2) {
        return findExchangeByUserCodesFromQueue(userCode1, userCode2);
    }

    private static boolean canPairWith(WsContext user1, WsContext user2) {
        String code1 = getUserCode(user1);
        String code2 = getUserCode(user2);

        if (code1 == null || code2 == null) {
            return true;
        }

        return !isBlockedRelationship(code1, code2);
    }

    private static void pairingStart(WsContext user) {
        queue.removeIf(ex -> ex.a == user || ex.b == user);
        var exchange = queue.stream()
            .filter(ex -> ex.b == null && canPairWith(ex.a, user))
            .findFirst()
            .orElse(null);
        if (exchange != null) {
            exchange.b = user;
            send(exchange.a, new Message("PARTNER_FOUND", "GO_FIRST"));
            send(exchange.b, new Message("PARTNER_FOUND"));
        } else {
            queue.add(new Exchange(user));
        }
    }

    private static void pairingAbort(WsContext user) {
        var exchange = findExchange(user);
        if (exchange != null) {
            send(exchange.otherUser(user), new Message("PARTNER_LEFT"));
            queue.remove(exchange);
        }
    }

    private static void pairingDone(WsContext user) {
        var exchange = findExchange(user);
        if (exchange != null) {
            exchange.doneCount++;
            if (exchange.doneCount == 2) {
                addActivePair(exchange);
            }
        }

        queue.removeIf(ex -> ex.doneCount == 2);
    }

    private static Exchange findExchange(WsContext user) {
        return queue.stream()
            .filter(ex -> user.equals(ex.a) || user.equals(ex.b))
            .findFirst()
            .orElse(null);
    }

    private static void send(WsContext user, Message message) {
        if (user != null) {
            user.send(message);
        }
    }

    record Message(String name, String data) {

        public Message(String name) {
            this(name, null);
        }
    }

    static class Exchange {

        public WsContext a;
        public WsContext b;
        public int doneCount = 0;

        public Exchange(WsContext a) {
            this.a = a;
        }

        public WsContext otherUser(WsContext user) {
            return user.equals(a) ? b : a;
        }
    }

    static class ActivePair {
        public WsContext ctxA;
        public WsContext ctxB;
        public String userCodeA;
        public String userCodeB;

        public ActivePair(WsContext ctxA, WsContext ctxB, String userCodeA, String userCodeB) {
            this.ctxA = ctxA;
            this.ctxB = ctxB;
            this.userCodeA = userCodeA;
            this.userCodeB = userCodeB;
        }

        public boolean containsUser(String userCode) {
            return userCodeA.equals(userCode) || userCodeB.equals(userCode);
        }
    }

}
