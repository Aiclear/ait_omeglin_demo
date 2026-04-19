package com.github.blackz.user;

import com.github.blackz.Matchmaking;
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
                "and not (uf.xToYState = '0' and uf.yToXState = '0')",
                UserFriends.class
            )
            .setParameter("userCode", currentUserCode)
            .list()
        );

        List<FriendInfoDto> friendList = new ArrayList<>();
        for (UserFriends uf : friendships) {
            String friendCode;
            String myState;
            String friendState;

            if (currentUserCode.equals(uf.getUserCodeX())) {
                friendCode = uf.getUserCodeY();
                myState = uf.getXToYState();
                friendState = uf.getYToXState();
            } else {
                friendCode = uf.getUserCodeX();
                myState = uf.getYToXState();
                friendState = uf.getXToYState();
            }

            User friendUser = findUserByCode(friendCode);
            if (friendUser != null) {
                FriendInfoDto friendInfo = new FriendInfoDto();
                friendInfo.setUserCode(friendUser.getCode());
                friendInfo.setUsername(friendUser.getUsername());
                friendInfo.setEmail(friendUser.getEmail());
                friendInfo.setMyState(myState);
                friendInfo.setFriendState(friendState);

                String statusText = "正常";
                if ("2".equals(myState) && "2".equals(friendState)) {
                    statusText = "互相拉黑";
                } else if ("2".equals(myState)) {
                    statusText = "我已拉黑";
                } else if ("2".equals(friendState)) {
                    statusText = "对方拉黑我";
                }
                friendInfo.setStatus(statusText);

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

    public static void blockFriend(Context context) {
        BlockFriendDto blockDto = context.bodyAsClass(BlockFriendDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = blockDto.getFriendCode();

        UserFriends friendship = findFriendship(currentUserCode, friendCode);

        if (friendship == null) {
            context.json(ResultDto.error("不存在好友关系"));
            return;
        }

        String xToYState = friendship.getXToYState();
        String yToXState = friendship.getYToXState();

        if ("2".equals(currentUserCode.equals(friendship.getUserCodeX()) ? xToYState : yToXState)) {
            context.json(ResultDto.error("您已经拉黑了该好友"));
            return;
        }

        if (currentUserCode.equals(friendship.getUserCodeX())) {
            friendship.setXToYState("2");
        } else {
            friendship.setYToXState("2");
        }
        friendship.setUpdateTime(LocalDateTime.now());

        AppHibernate.inTransaction(session -> session.update(friendship));

        Matchmaking.disconnectUsers(currentUserCode, friendCode);

        context.json(ResultDto.ok("已成功拉黑好友"));
    }

    public static void unblockFriend(Context context) {
        UnblockFriendDto unblockDto = context.bodyAsClass(UnblockFriendDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = unblockDto.getFriendCode();

        UserFriends friendship = findFriendship(currentUserCode, friendCode);

        if (friendship == null) {
            context.json(ResultDto.error("不存在好友关系"));
            return;
        }

        String myState = currentUserCode.equals(friendship.getUserCodeX()) 
            ? friendship.getXToYState() 
            : friendship.getYToXState();

        if (!"2".equals(myState)) {
            context.json(ResultDto.error("该好友不在您的黑名单中"));
            return;
        }

        if (currentUserCode.equals(friendship.getUserCodeX())) {
            friendship.setXToYState("1");
        } else {
            friendship.setYToXState("1");
        }
        friendship.setUpdateTime(LocalDateTime.now());

        AppHibernate.inTransaction(session -> session.update(friendship));

        context.json(ResultDto.ok("已成功解除拉黑"));
    }

    public static void removeFriend(Context context) {
        RemoveFriendDto removeDto = context.bodyAsClass(RemoveFriendDto.class);
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = removeDto.getFriendCode();

        UserFriends friendship = findFriendship(currentUserCode, friendCode);

        if (friendship == null) {
            context.json(ResultDto.error("不存在好友关系"));
            return;
        }

        AppHibernate.inTransaction(session -> session.delete(friendship));

        Matchmaking.disconnectUsers(currentUserCode, friendCode);

        context.json(ResultDto.ok("已成功删除好友"));
    }

    public static void getFriendshipState(Context context) {
        UserInformation userInfo = SecurityContext.getContext();
        String currentUserCode = userInfo.getUserCode();
        String friendCode = context.queryParam("friendCode");

        if (friendCode == null || friendCode.trim().isEmpty()) {
            context.json(ResultDto.error("请提供好友编码"));
            return;
        }

        UserFriends friendship = findFriendship(currentUserCode, friendCode);

        if (friendship == null) {
            context.json(ResultDto.ok(FriendshipStateDto.NO_RELATION));
            return;
        }

        String myState;
        String friendState;

        if (currentUserCode.equals(friendship.getUserCodeX())) {
            myState = friendship.getXToYState();
            friendState = friendship.getYToXState();
        } else {
            myState = friendship.getYToXState();
            friendState = friendship.getXToYState();
        }

        FriendshipStateDto stateDto = new FriendshipStateDto();
        stateDto.setMyState(myState);
        stateDto.setFriendState(friendState);

        if ("0".equals(myState) && "0".equals(friendState)) {
            if (currentUserCode.equals(friendship.getProactiveUserCode())) {
                stateDto.setStatus("PENDING_CONFIRM");
            } else {
                stateDto.setStatus("WAITING_MY_CONFIRM");
            }
        } else if ("1".equals(myState) && "1".equals(friendState)) {
            stateDto.setStatus("FRIENDS");
        } else if ("2".equals(myState) || "2".equals(friendState)) {
            if ("2".equals(myState) && "2".equals(friendState)) {
                stateDto.setStatus("BOTH_BLOCKED");
            } else if ("2".equals(myState)) {
                stateDto.setStatus("I_BLOCKED");
            } else {
                stateDto.setStatus("FRIEND_BLOCKED");
            }
        } else {
            stateDto.setStatus("OTHER");
        }

        context.json(ResultDto.ok(stateDto));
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
        private String myState;
        private String friendState;
        private String status;
    }

    @Data
    public static class PendingRequestDto {
        private String userCode;
        private String username;
        private LocalDateTime createTime;
    }

    @Data
    public static class BlockFriendDto {
        private String friendCode;
    }

    @Data
    public static class UnblockFriendDto {
        private String friendCode;
    }

    @Data
    public static class RemoveFriendDto {
        private String friendCode;
    }

    @Data
    public static class FriendshipStateDto {
        public static final FriendshipStateDto NO_RELATION = new FriendshipStateDto();
        static {
            NO_RELATION.setStatus("NO_RELATION");
        }

        private String myState;
        private String friendState;
        private String status;
    }
}
