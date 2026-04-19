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
            this.#addToLog("local", this.#input.value);
            this.#peerConnection.dataChannel.send(
                JSON.stringify({chat: this.#input.value}));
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

    #addToLog(owner, message) {
        if ("local" === owner) {
            this.#handleLocalLog(owner, message);
        } else if ("remote" === owner) {
            this.#handleRemoteMessage(owner, message);
        } else {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">${message}</div>`);
        }

        this.#log.scrollTop = this.#log.scrollHeight;
    }

    #handleLocalLog(owner, message) {
        const trimmedMessage = message.trim();
        
        if (trimmedMessage === "@make_friend") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">已发送好友请求，正在等待对方确认... 😊</div>`);
        } else if (trimmedMessage === "@friends") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">正在查询好友列表...</div>`);
            this.#loadFriendsList();
        } else if (trimmedMessage === "@pending") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">正在查询待处理的好友申请...</div>`);
            this.#loadPendingRequests();
        } else {
            this.#justAddToLog(owner, message);
        }
    }

    #handleRemoteMessage(owner, message) {
        const trimmedMessage = message.trim();
        
        if (trimmedMessage === "@make_friend") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">
                              对方申请成为好友 
                              <button class="btn-accept-friend" data-user-code="" style="margin-left: 10px; padding: 5px 10px; background-color: #4CAF50; color: white; border: none; border-radius: 4px; cursor: pointer;">确认</button> 
                              <button class="btn-refuse-friend" data-user-code="" style="margin-left: 5px; padding: 5px 10px; background-color: #f44336; color: white; border: none; border-radius: 4px; cursor: pointer;">拒绝</button>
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
        } else if (trimmedMessage === "@friend.no") {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}">对方拒绝了你的好友申请</div>`);
        } else if (trimmedMessage.startsWith("@friend.ok")) {
            let remoteUserInfo = JSON.parse(trimmedMessage.split("$")[1]);

            const that = this;
            b_post("/api/user_friends/make", {
                friendCode: remoteUserInfo.userCode,
            }, () => {
                that.#log.insertAdjacentHTML("beforeend",
                    `<div class="message ${owner}">${remoteUserInfo.username} 同意了你的好友申请，你们现在是好友了！</div>`);
            }, (err) => {
                that.#log.insertAdjacentHTML("beforeend",
                    `<div class="message ${owner}">添加失败: ${err.message || JSON.stringify(err)}</div>`);
            });
        } else if (trimmedMessage === "@friends") {
            this.#loadFriendsList();
        } else if (trimmedMessage === "@pending") {
            this.#loadPendingRequests();
        } else {
            this.#justAddToLog(owner, message);
        }
    }

    #handleAcceptFriend(acceptBtn, refuseBtn) {
        const userInfo = getUserInfo();
        const that = this;

        this.#peerConnection.dataChannel.send(
            JSON.stringify({
                chat: `@friend.ok$${JSON.stringify({
                    userCode: userInfo.code,
                    username: userInfo.username
                })}`
            })
        );

        b_post("/api/user_friends/accept", {
            friendCode: acceptBtn.dataset.userCode || "temp_code",
        }, () => {
            acceptBtn.style.display = 'none';
            refuseBtn.style.display = 'none';
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">已同意好友申请</div>`);
        }, (err) => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">操作失败: ${err.message || JSON.stringify(err)}</div>`);
        });
    }

    #handleRefuseFriend(acceptBtn, refuseBtn) {
        this.#peerConnection.dataChannel.send(
            JSON.stringify({chat: "@friend.no"})
        );

        acceptBtn.style.display = 'none';
        refuseBtn.style.display = 'none';
        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message server">已拒绝好友申请</div>`);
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

    #justAddToLog(owner, message) {
        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message ${owner}">${message}</div>`);
    }
}
