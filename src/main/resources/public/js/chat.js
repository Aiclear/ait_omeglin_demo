import {b_post, getUserInfo, post} from "./util.js";

const HELP_MESSAGE = `
<div class="message server" style="white-space: pre-line;">
<strong>📖 Omeglin 指令帮助文档</strong>

<strong>【好友相关指令】</strong>
@make_friend          - 向当前聊天的陌生人发送好友申请
@friends              - 查看您的好友列表
@pending              - 查看待处理的好友申请
@block <好友编码>     - 拉黑指定好友（例如：@block ABC123）
@unblock <好友编码>   - 解除拉黑指定好友（例如：@unblock ABC123）
@remove <好友编码>    - 删除指定好友（例如：@remove ABC123）

<strong>【其他指令】</strong>
@help                 - 显示此帮助信息

<strong>【聊天功能】</strong>
• 支持发送表情符号（使用系统自带的表情键盘）
• 支持发送图片（点击表情按钮旁边的图片按钮）

<strong>【注意】</strong>
• 好友编码可通过 @friends 指令查看
• 拉黑后将无法收到对方的消息
• 删除好友后关系将永久移除
</div>`;

const EMOJIS = [
    "😀", "😂", "🥰", "😎", "🤔", "😴", "😭", "😡",
    "👍", "👎", "👏", "🙏", "💪", "❤️", "🔥", "⭐",
    "🎉", "🎊", "🎁", "🌹", "☀️", "🌙", "🌈", "🍕",
    "☕", "🎵", "📷", "💻", "🚗", "✈️", "🏠", "🐱",
    "🐶", "🦋", "🌸", "🍀", "🎯", "💰", "🎓", "🏆"
];

export class Chat {

    #input = document.getElementById("chatInput");
    #sendBtn = document.getElementById("chatSend");
    #log = document.getElementById("chatLog");
    #peerConnection;
    #emojiBtn;
    #imageBtn;
    #imageInput;
    #emojiPanel;

    constructor(peerConnection) {
        this.#peerConnection = peerConnection;
        this.updateUi("NOT_CONNECTED");
        this.#emojiBtn = document.getElementById("emojiBtn");
        this.#imageBtn = document.getElementById("imageBtn");
        this.#imageInput = document.getElementById("imageInput");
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

        this.#initEmojiPanel();
        this.#initImageUpload();
    }

    #initEmojiPanel() {
        this.#emojiPanel = document.createElement("div");
        this.#emojiPanel.className = "emoji-panel";
        this.#emojiPanel.style.display = "none";

        let emojiGrid = document.createElement("div");
        emojiGrid.className = "emoji-grid";

        EMOJIS.forEach(emoji => {
            let emojiSpan = document.createElement("span");
            emojiSpan.textContent = emoji;
            emojiSpan.style.cursor = "pointer";
            emojiSpan.style.fontSize = "20px";
            emojiSpan.style.padding = "5px";
            emojiSpan.style.borderRadius = "4px";
            emojiSpan.addEventListener("click", () => {
                this.#input.value += emoji;
                this.#input.focus();
                this.#hideEmojiPanel();
            });
            emojiSpan.addEventListener("mouseenter", () => {
                emojiSpan.style.backgroundColor = "#f0f0f0";
            });
            emojiSpan.addEventListener("mouseleave", () => {
                emojiSpan.style.backgroundColor = "transparent";
            });
            emojiGrid.appendChild(emojiSpan);
        });

        this.#emojiPanel.appendChild(emojiGrid);
        this.#emojiBtn.parentNode.insertBefore(this.#emojiPanel, this.#emojiBtn.nextSibling);

        this.#emojiBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            this.#toggleEmojiPanel();
        });

        document.addEventListener("click", (e) => {
            if (this.#emojiPanel && !this.#emojiPanel.contains(e.target) && e.target !== this.#emojiBtn) {
                this.#hideEmojiPanel();
            }
        });
    }

    #toggleEmojiPanel() {
        if (this.#emojiPanel.style.display === "none") {
            this.#emojiPanel.style.display = "block";
        } else {
            this.#emojiPanel.style.display = "none";
        }
    }

    #hideEmojiPanel() {
        if (this.#emojiPanel) {
            this.#emojiPanel.style.display = "none";
        }
    }

    #initImageUpload() {
        this.#imageBtn.addEventListener("click", () => {
            if (this.#peerConnection.dataChannel === null) {
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message server">请先连接到聊天对象后再发送图片</div>`);
                this.#log.scrollTop = this.#log.scrollHeight;
                return;
            }
            this.#imageInput.click();
        });

        this.#imageInput.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (!file) return;

            if (!file.type.startsWith("image/")) {
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message server">请选择图片文件</div>`);
                this.#log.scrollTop = this.#log.scrollHeight;
                return;
            }

            if (file.size > 5 * 1024 * 1024) {
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message server">图片大小不能超过5MB</div>`);
                this.#log.scrollTop = this.#log.scrollHeight;
                return;
            }

            const reader = new FileReader();
            reader.onload = (event) => {
                const base64Image = event.target.result;
                this.#sendImage(base64Image, file.type);
            };
            reader.readAsDataURL(file);
            this.#imageInput.value = "";
        });
    }

    #sendImage(base64Data, mimeType) {
        const imageMessage = `@image$${base64Data}`;
        this.#peerConnection.dataChannel.send(
            JSON.stringify({chat: imageMessage}));

        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message local"><img src="${base64Data}" class="chat-image" alt="图片"></div>`);
        this.#log.scrollTop = this.#log.scrollHeight;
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
        } else if (trimmedMessage === "@help") {
            this.#log.insertAdjacentHTML("beforeend", HELP_MESSAGE);
        } else if (trimmedMessage.startsWith("@block ")) {
            const friendCode = trimmedMessage.substring(7).trim();
            this.#handleBlockFriend(friendCode);
        } else if (trimmedMessage.startsWith("@unblock ")) {
            const friendCode = trimmedMessage.substring(9).trim();
            this.#handleUnblockFriend(friendCode);
        } else if (trimmedMessage.startsWith("@remove ")) {
            const friendCode = trimmedMessage.substring(8).trim();
            this.#handleRemoveFriend(friendCode);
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
        } else if (trimmedMessage.startsWith("@image$")) {
            const imageData = trimmedMessage.substring(7);
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}"><img src="${imageData}" class="chat-image" alt="图片"></div>`);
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

    #handleBlockFriend(friendCode) {
        if (!friendCode) {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">请指定要拉黑的好友编码，格式：@block <好友编码></div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
            return;
        }

        const that = this;
        b_post("/api/user_friends/block", {
            friendCode: friendCode,
        }, () => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">已拉黑好友：${friendCode}</div>`);
            that.#log.scrollTop = that.#log.scrollHeight;
        }, (err) => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">拉黑失败: ${err.message || JSON.stringify(err)}</div>`);
            that.#log.scrollTop = that.#log.scrollHeight;
        });
    }

    #handleUnblockFriend(friendCode) {
        if (!friendCode) {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">请指定要解除拉黑的好友编码，格式：@unblock <好友编码></div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
            return;
        }

        const that = this;
        b_post("/api/user_friends/unblock", {
            friendCode: friendCode,
        }, () => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">已解除拉黑好友：${friendCode}</div>`);
            that.#log.scrollTop = that.#log.scrollHeight;
        }, (err) => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">解除拉黑失败: ${err.message || JSON.stringify(err)}</div>`);
            that.#log.scrollTop = that.#log.scrollHeight;
        });
    }

    #handleRemoveFriend(friendCode) {
        if (!friendCode) {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">请指定要删除的好友编码，格式：@remove <好友编码></div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
            return;
        }

        const that = this;
        b_post("/api/user_friends/remove", {
            friendCode: friendCode,
        }, () => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">已删除好友：${friendCode}</div>`);
            that.#log.scrollTop = that.#log.scrollHeight;
        }, (err) => {
            that.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">删除好友失败: ${err.message || JSON.stringify(err)}</div>`);
            that.#log.scrollTop = that.#log.scrollHeight;
        });
    }
}
