package com.github.blackz.user;

import com.github.blackz.ResultDto;
import com.github.blackz.db.AppHibernate;
import com.github.blackz.db.entity.User;
import com.github.blackz.db.entity.UserFriends;
import com.github.blackz.security.SecurityContext;
import com.github.blackz.security.UserInformation;
import io.javalin.http.Context;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import lombok.Data;
import lombok.extern.slf4j.Slf4j;

@Slf4j
public class UserFriendsHandler {

    public static void makeFriend(Context context) {
        MakeFriendDto makeFriendDto = context.bodyAsClass(MakeFriendDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = makeFriendDto.getFriendCode();

        if (currentUserCode.equals(friendCode)) {
            context.json(ResultDto.error("不能添加自己为好友"));
            return;
        }

        UserFriends existingFriendship = findFriendship(currentUserCode, friendCode);

        if (existingFriendship != null) {
            if ("1".equals(existingFriendship.getXToYState()) && "1".equals(existingFriendship.getYToXState())) {
                context.json(ResultDto.error("你们已经是好友了"));
                return;
            }
        }

        UserFriends userFriends = new UserFriends();
        if (currentUserCode.compareTo(friendCode) < 0) {
            userFriends.setUserCodeX(currentUserCode);
            userFriends.setUserCodeY(friendCode);
        } else {
            userFriends.setUserCodeX(friendCode);
            userFriends.setUserCodeY(currentUserCode);
        }
        userFriends.setProactiveUserCode(friendCode);
        userFriends.setXToYState("1");
        userFriends.setYToXState("1");
        userFriends.setCreateTime(LocalDateTime.now());
        userFriends.setUpdateTime(LocalDateTime.now());

        AppHibernate.inTransaction(statelessSession -> statelessSession.insert(userFriends));

        context.json(ResultDto.ok());
    }

    public static void acceptFriend(Context context) {
        AcceptFriendDto acceptFriendDto = context.bodyAsClass(AcceptFriendDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();

        UserFriends friendship = findFriendship(currentUserCode, acceptFriendDto.getFriendCode());

        if (friendship == null) {
            context.json(ResultDto.error("不存在好友申请"));
            return;
        }

        if ("1".equals(friendship.getXToYState()) && "1".equals(friendship.getYToXState())) {
            context.json(ResultDto.error("你们已经是好友了"));
            return;
        }

        if (currentUserCode.equals(friendship.getProactiveUserCode())) {
            context.json(ResultDto.error("不能确认自己发起的申请"));
            return;
        }

        friendship.setXToYState("1");
        friendship.setYToXState("1");
        friendship.setUpdateTime(LocalDateTime.now());

        AppHibernate.inTransaction(session -> session.update(friendship));

        context.json(ResultDto.ok());
    }

    public static void listFriends(Context context) {
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();

        List<UserFriends> friendships = AppHibernate.fromTransaction(session ->
            session.createQuery(
                "select uf from UserFriends uf " +
                "where (uf.userCodeX = :userCode or uf.userCodeY = :userCode) " +
                "and uf.xToYState = '1' and uf.yToXState = '1'",
                UserFriends.class
            )
            .setParameter("userCode", currentUserCode)
            .list()
        );

        List<FriendInfoDto> friendList = new ArrayList<>();
        for (UserFriends uf : friendships) {
            String friendCode;
            if (currentUserCode.equals(uf.getUserCodeX())) {
                friendCode = uf.getUserCodeY();
            } else {
                friendCode = uf.getUserCodeX();
            }

            User friendUser = findUserByCode(friendCode);
            if (friendUser != null) {
                FriendInfoDto friendInfo = new FriendInfoDto();
                friendInfo.setUserCode(friendUser.getCode());
                friendInfo.setUsername(friendUser.getUsername());
                friendInfo.setEmail(friendUser.getEmail());
                friendList.add(friendInfo);
            }
        }

        context.json(ResultDto.ok(friendList));
    }

    public static void listPendingRequests(Context context) {
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();

        List<UserFriends> pendingRequests = AppHibernate.fromTransaction(session ->
            session.createQuery(
                "select uf from UserFriends uf " +
                "where (uf.userCodeX = :userCode or uf.userCodeY = :userCode) " +
                "and uf.xToYState = '0' and uf.yToXState = '0' " +
                "and uf.proactiveUserCode != :userCode",
                UserFriends.class
            )
            .setParameter("userCode", currentUserCode)
            .list()
        );

        List<PendingRequestDto> requestList = new ArrayList<>();
        for (UserFriends uf : pendingRequests) {
            String requesterCode = uf.getProactiveUserCode();
            User requester = findUserByCode(requesterCode);
            if (requester != null) {
                PendingRequestDto request = new PendingRequestDto();
                request.setUserCode(requester.getCode());
                request.setUsername(requester.getUsername());
                request.setCreateTime(uf.getCreateTime());
                requestList.add(request);
            }
        }

        context.json(ResultDto.ok(requestList));
    }

    public static void blockFriend(Context context) {
        FriendActionDto actionDto = context.bodyAsClass(FriendActionDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = actionDto.getFriendCode();

        UserFriends friendship = findFriendship(currentUserCode, friendCode);

        if (friendship == null) {
            context.json(ResultDto.error("不存在该好友关系"));
            return;
        }

        if (!("1".equals(friendship.getXToYState()) && "1".equals(friendship.getYToXState()))) {
            context.json(ResultDto.error("对方还不是您的好友"));
            return;
        }

        if (currentUserCode.equals(friendship.getUserCodeX())) {
            friendship.setXToYState("2");
        } else {
            friendship.setYToXState("2");
        }
        friendship.setUpdateTime(LocalDateTime.now());

        AppHibernate.inTransaction(session -> session.update(friendship));

        context.json(ResultDto.ok());
    }

    public static void unblockFriend(Context context) {
        FriendActionDto actionDto = context.bodyAsClass(FriendActionDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = actionDto.getFriendCode();

        UserFriends friendship = findFriendship(currentUserCode, friendCode);

        if (friendship == null) {
            context.json(ResultDto.error("不存在该好友关系"));
            return;
        }

        if (currentUserCode.equals(friendship.getUserCodeX())) {
            if (!"2".equals(friendship.getXToYState())) {
                context.json(ResultDto.error("您未拉黑该好友"));
                return;
            }
            friendship.setXToYState("1");
        } else {
            if (!"2".equals(friendship.getYToXState())) {
                context.json(ResultDto.error("您未拉黑该好友"));
                return;
            }
            friendship.setYToXState("1");
        }
        friendship.setUpdateTime(LocalDateTime.now());

        AppHibernate.inTransaction(session -> session.update(friendship));

        context.json(ResultDto.ok());
    }

    public static void removeFriend(Context context) {
        FriendActionDto actionDto = context.bodyAsClass(FriendActionDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = actionDto.getFriendCode();

        UserFriends friendship = findFriendship(currentUserCode, friendCode);

        if (friendship == null) {
            context.json(ResultDto.error("不存在该好友关系"));
            return;
        }

        AppHibernate.inTransaction(session -> session.delete(friendship));

        context.json(ResultDto.ok());
    }

    private static UserFriends findFriendship(String userCode1, String userCode2) {
        String codeX = userCode1.compareTo(userCode2) < 0 ? userCode1 : userCode2;
        String codeY = userCode1.compareTo(userCode2) < 0 ? userCode2 : userCode1;

        return AppHibernate.fromTransaction(session ->
            session.createQuery(
                "select uf from UserFriends uf " +
                "where uf.userCodeX = :codeX and uf.userCodeY = :codeY",
                UserFriends.class
            )
            .setParameter("codeX", codeX)
            .setParameter("codeY", codeY)
            .getSingleResultOrNull()
        );
    }

    private static User findUserByCode(String userCode) {
        return AppHibernate.fromTransaction(session ->
            session.createQuery(
                "select u from User u where u.code = :code", User.class
            )
            .setParameter("code", userCode)
            .getSingleResultOrNull()
        );
    }

    @Data
    public static class MakeFriendDto {
        private String friendCode;
    }

    @Data
    public static class AcceptFriendDto {
        private String friendCode;
    }

    @Data
    public static class FriendInfoDto {
        private String userCode;
        private String username;
        private String email;
    }

    @Data
    public static class PendingRequestDto {
        private String userCode;
        private String username;
        private LocalDateTime createTime;
    }

    @Data
    public static class FriendActionDto {
        private String friendCode;
    }
}
