import {b_post, getUserInfo, post} from "./util.js";

export class Chat {

    #input = document.getElementById("chatInput");
    #sendBtn = document.getElementById("chatSend");
    #log = document.getElementById("chatLog");
    #peerConnection;

    constructor(peerConnection) {
        this.#peerConnection = peerConnection;
        this.updateUi("NOT_CONNECTED");
        this.#sendBtn.addEventListener("click", () => {
            if (this.#peerConnection.dataChannel === null) {
                return console.log(
                    "No data channel");
            }
            if (this.#input.value.trim() === "") {
                return this.#input.value = "";
            }
            this.#handleSendMessage(this.#input.value);
            this.#input.value = "";
        });

        this.#input.addEventListener("keyup", event => {
            if (event.key !== "Enter") {
                return;
            }
            this.#sendBtn.click();
        });
    }

    updateUi(state) {
        if (["NOT_CONNECTED", "CONNECTING", "CONNECTED"].includes(state)) {
            this.#log.innerHTML = "";
        }
        if (state === "NOT_CONNECTED") {
            this.#addToLog("server",
                "Click 'Find Stranger' to connect with a random person!");
        }
        if (state === "CONNECTING") {
            this.#addToLog("server",
                "Finding a stranger for you to chat with...");
        }
        if (state === "CONNECTED") {
            this.#addToLog("server",
                "You're talking to a random person. Say hi!");
        }
        if (state === "DISCONNECTED_LOCAL") {
            this.#addToLog("server",
                "You disconnected");
        }
        if (state === "DISCONNECTED_REMOTE") {
            this.#addToLog("server",
                "Stranger disconnected");
        }
    }

    addRemoteMessage = (message) => this.#addToLog("remote", message)

    #handleSendMessage(message) {
        const trimmedMessage = message.trim();
        const userInfo = getUserInfo();

        if (trimmedMessage === "@make_friend") {
            const requestMessage = `@make_friend$${JSON.stringify({
                userCode: userInfo.code,
                username: userInfo.username
            })}`;
            this.#peerConnection.dataChannel.send(
                JSON.stringify({chat: requestMessage}));
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message local">已发送好友请求，正在等待对方确认... 😊</div>`);
        } else if (trimmedMessage === "@friends") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message local">正在查询好友列表...</div>`);
            this.#peerConnection.dataChannel.send(
                JSON.stringify({chat: trimmedMessage}));
            this.#loadFriendsList();
        } else if (trimmedMessage === "@pending") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message local">正在查询待处理的好友申请...</div>`);
            this.#peerConnection.dataChannel.send(
                JSON.stringify({chat: trimmedMessage}));
            this.#loadPendingRequests();
        } else {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message local">${message}</div>`);
            this.#peerConnection.dataChannel.send(
                JSON.stringify({chat: message}));
        }

        this.#log.scrollTop = this.#log.scrollHeight;
    }

    #addToLog(owner, message) {
        if ("local" === owner) {
            return;
        } else if ("remote" === owner) {
            this.#handleRemoteMessage(owner, message);
        } else {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">${message}</div>`);
        }

        this.#log.scrollTop = this.#log.scrollHeight;
    }

    #handleRemoteMessage(owner, message) {
        const trimmedMessage = message.trim();

        if (trimmedMessage.startsWith("@make_friend$")) {
            try {
                const requesterInfo = JSON.parse(trimmedMessage.substring(13));
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message ${owner}">
                                  ${requesterInfo.username} 申请成为好友 
                                  <button class="btn-accept-friend" data-user-code="${requesterInfo.userCode}" data-username="${requesterInfo.username}" style="margin-left: 10px; padding: 5px 10px; background-color: #4CAF50; color: white; border: none; border-radius: 4px; cursor: pointer;">确认</button> 
                                  <button class="btn-refuse-friend" data-user-code="${requesterInfo.userCode}" data-username="${requesterInfo.username}" style="margin-left: 5px; padding: 5px 10px; background-color: #f44336; color: white; border: none; border-radius: 4px; cursor: pointer;">拒绝</button>
                              </div>`);

                const that = this;
                const lastMessage = this.#log.lastElementChild;
                const acceptBtn = lastMessage.querySelector('.btn-accept-friend');
                const refuseBtn = lastMessage.querySelector('.btn-refuse-friend');

                if (acceptBtn) {
                    acceptBtn.addEventListener('click', function() {
                        that.#handleAcceptFriend(acceptBtn, refuseBtn);
                    });
                }

                if (refuseBtn) {
                    refuseBtn.addEventListener('click', function() {
                        that.#handleRefuseFriend(acceptBtn, refuseBtn);
                    });
                }
            } catch (e) {
                console.error("解析好友请求信息失败:", e);
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message ${owner}">对方发送了好友请求，但信息解析失败</div>`);
            }
        } else if (trimmedMessage === "@friend.no") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">对方拒绝了你的好友申请</div>`);
        } else if (trimmedMessage.startsWith("@friend.ok$")) {
            try {
                const confirmerInfo = JSON.parse(trimmedMessage.substring(11));
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message ${owner}">${confirmerInfo.username} 同意了你的好友申请，你们现在是好友了！</div>`);
            } catch (e) {
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message ${owner}">对方同意了你的好友申请！</div>`);
            }
        } else if (trimmedMessage === "@friends") {
            this.#loadFriendsList();
        } else if (trimmedMessage === "@pending") {
            this.#loadPendingRequests();
        } else {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">${message}</div>`);
        }

        this.#log.scrollTop = this.#log.scrollHeight;
    }

    #handleAcceptFriend(acceptBtn, refuseBtn) {
        const userInfo = getUserInfo();
        const requesterCode = acceptBtn.dataset.userCode;
        const requesterName = acceptBtn.dataset.username;
        const that = this;

        b_post("/api/user_friends/make", {
            friendCode: requesterCode,
        }, () => {
            acceptBtn.style.display = 'none';
            refuseBtn.style.display = 'none';
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">已同意和 ${requesterName} 成为好友</div>`);

            that.#peerConnection.dataChannel.send(
                JSON.stringify({
                    chat: `@friend.ok$${JSON.stringify({
                        userCode: userInfo.code,
                        username: userInfo.username
                    })}`
                })
            );
        }, (err) => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">操作失败: ${err.message || JSON.stringify(err)}</div>`);
        });
    }

    #handleRefuseFriend(acceptBtn, refuseBtn) {
        const requesterName = acceptBtn.dataset.username || "对方";

        this.#peerConnection.dataChannel.send(
            JSON.stringify({chat: "@friend.no"})
        );

        acceptBtn.style.display = 'none';
        refuseBtn.style.display = 'none';
        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message server">已拒绝了 ${requesterName} 的好友申请</div>`);
    }

    async #loadFriendsList() {
        try {
            const response = await post("/api/user_friends/list", null);

            if (response && response.code === "200" && response.data) {
                const friends = response.data;

                if (friends.length === 0) {
                    this.#log.insertAdjacentHTML("beforeend",
                        `<div class="message server">
                            <strong>📋 我的好友列表</strong><br>
                            暂无好友
                        </div>`);
                } else {
                    let friendListHtml = `<div class="message server"><strong>📋 我的好友列表 (共${friends.length}位)</strong><br><ul style="margin: 10px 0; padding-left: 20px;">`;
                    friends.forEach(friend => {
                        friendListHtml += `<li>👤 ${friend.username} (${friend.userCode})</li>`;
                    });
                    friendListHtml += `</ul></div>`;

                    this.#log.insertAdjacentHTML("beforeend", friendListHtml);
                }
            } else {
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message server">查询好友列表失败: ${response?.message || '未知错误'}</div>`);
            }
        } catch (error) {
            console.error("查询好友列表失败:", error);
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">查询好友列表时发生错误</div>`);
        }

        this.#log.scrollTop = this.#log.scrollHeight;
    }

    async #loadPendingRequests() {
        try {
            const response = await post("/api/user_friends/pending", null);

            if (response && response.code === "200" && response.data) {
                const requests = response.data;

                if (requests.length === 0) {
                    this.#log.insertAdjacentHTML("beforeend",
                        `<div class="message server">
                            <strong>📩 待处理的好友申请</strong><br>
                            暂无待处理的申请
                        </div>`);
                } else {
                    let requestListHtml = `<div class="message server"><strong>📩 待处理的好友申请 (共${requests.length}条)</strong><br><ul style="margin: 10px 0; padding-left: 20px;">`;
                    requests.forEach(request => {
                        requestListHtml += `<li>👤 ${request.username} (${request.userCode}) - ${request.createTime || '未知时间'}</li>`;
                    });
                    requestListHtml += `</ul></div>`;

                    this.#log.insertAdjacentHTML("beforeend", requestListHtml);
                }
            } else {
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message server">查询待处理申请失败: ${response?.message || '未知错误'}</div>`);
            }
        } catch (error) {
            console.error("查询待处理申请失败:", error);
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">查询待处理申请时发生错误</div>`);
        }

        this.#log.scrollTop = this.#log.scrollHeight;
    }
}
