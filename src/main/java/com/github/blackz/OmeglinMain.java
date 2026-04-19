package com.github.blackz;

import static io.javalin.apibuilder.ApiBuilder.path;
import static io.javalin.apibuilder.ApiBuilder.post;

import com.github.blackz.auth.AuthHandler;
import com.github.blackz.db.OmeglinSchema;
import com.github.blackz.security.SecurityContext;
import com.github.blackz.security.SecurityHandler;
import com.github.blackz.user.UserFriendsHandler;
import com.github.blackz.user.UserHandler;
import io.javalin.Javalin;
import io.javalin.http.staticfiles.Location;
import io.jsonwebtoken.ExpiredJwtException;
import lombok.extern.slf4j.Slf4j;

@Slf4j
public class OmeglinMain {

    static void main() {
        // init schema
        OmeglinSchema.init();

        Javalin.create(config -> {
            config.staticFiles.add("src/main/resources/public", Location.EXTERNAL);

            // security filter
            config.router.mount(router -> {
                // 授权验证 token解析，设置对象的认证上下文
                router.before(new SecurityHandler(config.router));

                // 请求完成之后
                router.after(_ -> SecurityContext.removeContext());
            });

            // api
            config.router.apiBuilder(() -> {
                // auth
                path("/api/auth", () -> {
                    post("/register", AuthHandler::register);
                    post("/token", AuthHandler::token);
                    post("/refreshToken", AuthHandler::refreshToken);
                    post("/logout", AuthHandler::logout);
                });

                // user
                path("/api/user", () -> post("/userInfo", UserHandler::queryUserInfo));

                // user_friends
                path("/api/user_friends", () -> {
                    // 发起好友申请
                    post("/make", UserFriendsHandler::makeFriend);
                    // 确认好友申请
                    post("/accept", UserFriendsHandler::acceptFriend);
                    // 查询好友列表
                    post("/list", UserFriendsHandler::listFriends);
                    // 查询待处理的好友申请
                    post("/pending", UserFriendsHandler::listPendingRequests);
                    // 拉黑好友
                    post("/block", UserFriendsHandler::blockFriend);
                    // 解除拉黑
                    post("/unblock", UserFriendsHandler::unblockFriend);
                    // 删除好友
                    post("/remove", UserFriendsHandler::removeFriend);
                    // 查询好友关系状态
                    post("/state", UserFriendsHandler::getFriendshipState);
                });
            });

            // ws
            config.router.mount(router -> router.ws("/api/matchmaking", Matchmaking::websocket));
        }).exception(Exception.class, (e, context) -> {
            // 处理 token过期的异常
            if (e instanceof ExpiredJwtException) {
                context.redirect("/login.html");
            } else {
                log.error("An error occurred while processing the request", e);
                String contentType = context.header("Content-Type");
                if ("application/json".equals(contentType)) {
                    context.json(ResultDto.error());
                } else {
                    context.redirect("/login.html");
                }
            }
        }).start(7070);
    }
}
