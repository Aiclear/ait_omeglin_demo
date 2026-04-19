import {b_post, getUserInfo, post} from "./util.js";

const COMMANDS = {
    help: {
        description: "显示所有可用指令",
        usage: "@help",
        example: "@help"
    },
    make_friend: {
        description: "向当前聊天对象发送好友申请",
        usage: "@make_friend",
        example: "@make_friend",
        requireConnection: true
    },
    friends: {
        description: "查看我的好友列表",
        usage: "@friends",
        example: "@friends"
    },
    pending: {
        description: "查看待处理的好友申请",
        usage: "@pending",
        example: "@pending"
    },
    block: {
        description: "拉黑指定好友",
        usage: "@block <用户编码>",
        example: "@block USER_123",
        requireArgs: true
    },
    unblock: {
        description: "解除拉黑指定好友",
        usage: "@unblock <用户编码>",
        example: "@unblock USER_123",
        requireArgs: true
    },
    remove_friend: {
        description: "删除指定好友",
        usage: "@remove_friend <用户编码>",
        example: "@remove_friend USER_123",
        requireArgs: true
    }
};

export class Chat {

    #input = document.getElementById("chatInput");
    #sendBtn = document.getElementById("chatSend");
    #log = document.getElementById("chatLog");
    #peerConnection;
    #emojiBtn = document.getElementById("emojiBtn");
    #emojiPicker = document.getElementById("emojiPicker");
    #imageBtn = document.getElementById("imageBtn");
    #imageInput = document.getElementById("imageInput");

    constructor(peerConnection) {
        this.#peerConnection = peerConnection;
        this.updateUi("NOT_CONNECTED");
        this.#initEventListeners();
    }

    #initEventListeners() {
        this.#sendBtn.addEventListener("click", () => {
            this.#handleSend();
        });

        this.#input.addEventListener("keyup", event => {
            if (event.key !== "Enter") {
                return;
            }
            this.#handleSend();
        });

        this.#emojiBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            this.#toggleEmojiPicker();
        });

        document.querySelectorAll('.emoji-item').forEach(item => {
            item.addEventListener('click', () => {
                const emoji = item.dataset.emoji;
                this.#input.value += emoji;
                this.#input.focus();
                this.#hideEmojiPicker();
            });
        });

        document.addEventListener('click', (e) => {
            if (!this.#emojiPicker.contains(e.target) && e.target !== this.#emojiBtn) {
                this.#hideEmojiPicker();
            }
        });

        this.#imageBtn.addEventListener("click", () => {
            this.#imageInput.click();
        });

        this.#imageInput.addEventListener("change", (e) => {
            const file = e.target.files[0];
            if (file) {
                this.#handleImageFile(file);
            }
            this.#imageInput.value = '';
        });

        this.#input.addEventListener('paste', (e) => {
            const items = e.clipboardData.items;
            for (let item of items) {
                if (item.type.indexOf('image') !== -1) {
                    e.preventDefault();
                    const file = item.getAsFile();
                    this.#handleImageFile(file);
                    break;
                }
            }
        });
    }

    #toggleEmojiPicker() {
        const picker = this.#emojiPicker;
        if (picker.style.display === 'none') {
            picker.style.display = 'block';
        } else {
            this.#hideEmojiPicker();
        }
    }

    #hideEmojiPicker() {
        this.#emojiPicker.style.display = 'none';
    }

    #handleImageFile(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            const imageData = e.target.result;
            this.#sendImage(imageData);
        };
        reader.readAsDataURL(file);
    }

    #sendImage(imageData) {
        const isConnected = this.#peerConnection.state === "CONNECTED" && 
                           this.#peerConnection.dataChannel !== null;

        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message local"><img src="${imageData}" class="chat-image" alt="图片"></div>`);

        if (isConnected) {
            this.#peerConnection.dataChannel.send(
                JSON.stringify({chat: `@image$${imageData}`})
            );
        }

        this.#log.scrollTop = this.#log.scrollHeight;
    }

    #handleSend() {
        if (this.#input.value.trim() === "") {
            return;
        }
        
        const message = this.#input.value;
        this.#input.value = "";

        if (this.#isCommand(message)) {
            this.#handleCommand(message);
        } else {
            this.#handleSendMessage(message);
        }
    }

    #isCommand(message) {
        return message.trim().startsWith('@');
    }

    #handleCommand(message) {
        const trimmed = message.trim();
        const parts = trimmed.substring(1).split(/\s+/);
        const commandName = parts[0].toLowerCase();
        const args = parts.slice(1).join(' ');

        switch (commandName) {
            case 'help':
                this.#showHelp();
                break;
            case 'make_friend':
                this.#handleMakeFriendCommand();
                break;
            case 'friends':
                this.#loadFriendsList();
                break;
            case 'pending':
                this.#loadPendingRequests();
                break;
            case 'block':
                this.#handleBlockCommand(args);
                break;
            case 'unblock':
                this.#handleUnblockCommand(args);
                break;
            case 'remove_friend':
                this.#handleRemoveFriendCommand(args);
                break;
            default:
                this.#log.insertAdjacentHTML("beforeend",
                    `<div class="message server">未知指令: ${commandName}。输入 @help 查看可用指令。</div>`);
        }
        this.#log.scrollTop = this.#log.scrollHeight;
    }

    #showHelp() {
        let helpHtml = `<div class="message server">
            <strong>📖 可用指令列表</strong><br>
            <div style="margin-top: 10px; padding-left: 10px;">`;
        
        for (const [name, info] of Object.entries(COMMANDS)) {
            helpHtml += `
                <div style="margin-bottom: 8px;">
                    <strong>@${name}</strong><br>
                    &nbsp;&nbsp;描述: ${info.description}<br>
                    &nbsp;&nbsp;用法: <code>${info.usage}</code>`;
            if (info.example) {
                helpHtml += `<br>&nbsp;&nbsp;示例: <code>${info.example}</code>`;
            }
            helpHtml += `</div>`;
        }
        
        helpHtml += `
            </div>
            <div style="margin-top: 10px; padding-top: 10px; border-top: 1px dashed #ccc;">
                <strong>💡 其他功能:</strong><br>
                &nbsp;&nbsp;• 点击 😊 按钮选择表情<br>
                &nbsp;&nbsp;• 点击 🖼️ 按钮或直接粘贴图片发送图片<br>
                &nbsp;&nbsp;• 指令可在未连接陌生人时使用来管理好友
            </div>
        </div>`;
        
        this.#log.insertAdjacentHTML("beforeend", helpHtml);
    }

    #handleMakeFriendCommand() {
        const isConnected = this.#peerConnection.state === "CONNECTED" && 
                           this.#peerConnection.dataChannel !== null;

        if (!isConnected) {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">需要先连接到一个陌生人才能发送好友申请。</div>`);
            return;
        }

        const userInfo = getUserInfo();
        const requestMessage = `@make_friend$${JSON.stringify({
            userCode: userInfo.code,
            username: userInfo.username
        })}`;
        this.#peerConnection.dataChannel.send(
            JSON.stringify({chat: requestMessage}));
        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message local">已发送好友请求，正在等待对方确认... 😊</div>`);
        
        this.#log.scrollTop = this.#log.scrollHeight;
    }

    #handleBlockCommand(friendCode) {
        if (!friendCode || friendCode.trim() === '') {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">请指定要拉黑的好友编码。用法: @block <用户编码></div>`);
            return;
        }

        friendCode = friendCode.trim();
        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message server">正在拉黑好友 ${friendCode}...</div>`);

        b_post("/api/user_friends/block", {
            friendCode: friendCode
        }, () => {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">✅ 已成功拉黑好友 ${friendCode}。</div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
        }, (err) => {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">❌ 拉黑失败: ${err.message || JSON.stringify(err)}</div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
        });
    }

    #handleUnblockCommand(friendCode) {
        if (!friendCode || friendCode.trim() === '') {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">请指定要解除拉黑的好友编码。用法: @unblock <用户编码></div>`);
            return;
        }

        friendCode = friendCode.trim();
        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message server">正在解除拉黑好友 ${friendCode}...</div>`);

        b_post("/api/user_friends/unblock", {
            friendCode: friendCode
        }, () => {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">✅ 已成功解除拉黑好友 ${friendCode}。</div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
        }, (err) => {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">❌ 解除拉黑失败: ${err.message || JSON.stringify(err)}</div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
        });
    }

    #handleRemoveFriendCommand(friendCode) {
        if (!friendCode || friendCode.trim() === '') {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">请指定要删除的好友编码。用法: @remove_friend <用户编码></div>`);
            return;
        }

        friendCode = friendCode.trim();
        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message server">正在删除好友 ${friendCode}...</div>`);

        b_post("/api/user_friends/remove", {
            friendCode: friendCode
        }, () => {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">✅ 已成功删除好友 ${friendCode}。</div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
        }, (err) => {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">❌ 删除失败: ${err.message || JSON.stringify(err)}</div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
        });
    }

    updateUi(state) {
        if (["NOT_CONNECTED", "CONNECTING", "CONNECTED"].includes(state)) {
            this.#log.innerHTML = "";
        }
        if (state === "NOT_CONNECTED") {
            this.#addToLog("server",
                "点击 'Find Stranger' 连接陌生人！或输入 @help 查看可用指令。");
        }
        if (state === "CONNECTING") {
            this.#addToLog("server",
                "正在为您匹配陌生人...");
        }
        if (state === "CONNECTED") {
            this.#addToLog("server",
                "您正在与陌生人聊天，打个招呼吧！");
        }
        if (state === "DISCONNECTED_LOCAL") {
            this.#addToLog("server",
                "您已断开连接");
        }
        if (state === "DISCONNECTED_REMOTE") {
            this.#addToLog("server",
                "对方已断开连接");
        }
    }

    addRemoteMessage = (message) => this.#addToLog("remote", message)

    #handleSendMessage(message) {
        const trimmedMessage = message.trim();
        const userInfo = getUserInfo();
        const isConnected = this.#peerConnection.state === "CONNECTED" && 
                           this.#peerConnection.dataChannel !== null;

        if (trimmedMessage.startsWith("@")) {
            this.#handleCommand(message);
            return;
        }

        if (!isConnected) {
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message server">当前未连接到任何人。普通消息只能在连接时发送。</div>`);
            this.#log.scrollTop = this.#log.scrollHeight;
            return;
        }

        this.#log.insertAdjacentHTML("beforeend",
            `<div class="message local">${message}</div>`);
        this.#peerConnection.dataChannel.send(
            JSON.stringify({chat: message}));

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
        } else if (trimmedMessage.startsWith("@image$")) {
            const imageData = trimmedMessage.substring(7);
            this.#log.insertAdjacentHTML("beforeend",
                `<div class="message ${owner}"><img src="${imageData}" class="chat-image" alt="图片"></div>`);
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
                        let statusColor = '#4CAF50';
                        let statusEmoji = '✅';
                        if (friend.status === '我已拉黑') {
                            statusColor = '#ff9800';
                            statusEmoji = '🚫';
                        } else if (friend.status === '对方拉黑我') {
                            statusColor = '#f44336';
                            statusEmoji = '⚠️';
                        } else if (friend.status === '互相拉黑') {
                            statusColor = '#9e9e9e';
                            statusEmoji = '🔒';
                        }
                        friendListHtml += `<li>${statusEmoji} ${friend.username} (${friend.userCode}) - <span style="color:${statusColor}; font-weight:bold;">${friend.status}</span></li>`;
                    });
                    friendListHtml += `</ul>
                        <div style="margin-top: 10px; padding-top: 10px; border-top: 1px dashed #ccc;">
                            <em>提示: 使用 @block, @unblock, @remove_friend 指令管理好友</em><br>
                            <em>示例: @block USER_123, @unblock USER_123, @remove_friend USER_123</em>
                        </div>
                    </div>`;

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
