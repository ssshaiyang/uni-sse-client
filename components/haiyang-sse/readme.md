# uni-sse-client

> 🚀 跨端SSE流式通信插件，基于塔罗项目实战经验，完美支持uni-app多端环境

## 插件特性

- ✅ **真实流式传输** - 支持Server-Sent Events标准协议
- ✅ **全端适配** - 完美支持微信小程序、H5、APP等uni-app全端
- ✅ **高性能解析** - 基于ArrayBuffer的二进制数据流处理
- ✅ **稳定连接** - 内置心跳保活、指数退避重试机制
- ✅ **简单易用** - 提供函数式API，开箱即用
- ✅ **AI友好** - 专为AI对话、流式输出场景优化
- ✅ **实战验证** - 基于真实塔罗AI对话项目的成熟方案

## 技术原理

本插件基于以下核心技术实现：

### 微信小程序端
- 使用 `uni.request` 的 `enableChunked: true` 启用分块传输
- 通过 `responseType: 'arraybuffer'` 以二进制格式接收数据
- 利用 `onChunkReceived` 监听数据块的实时到达
- 自研数据解析链路：`ArrayBuffer → Uint8Array → getLines → getMessages`

### H5端
- 使用原生 `fetch` + `ReadableStream` 实现真实流式读取
- 支持标准SSE协议解析

### 连接管理
- 指数退避重试算法（退避倍数1.5，默认重试3次）
- 心跳保活机制，及时检测连接状态
- 完善的超时控制和资源清理

## 快速开始

### 1. 安装插件

通过HBuilderX插件市场搜索 `uni-sse-client` 并导入，或手动将插件文件夹复制到项目的 `uni_modules` 目录。

### 2. 基础用法

```javascript
import { createSSEClient } from '@/uni_modules/uni-sse-client/js_sdk/index.js'

// 创建SSE客户端
const sseClient = createSSEClient({
  timeout: 60000,           // 连接超时时间
  heartbeatTimeout: 30000,  // 心跳超时时间
  maxRetryCount: 3          // 最大重试次数
})

// 建立连接
sseClient.connect('https://your-api.com/stream', {
  method: 'POST',
  data: {
    message: 'Hello SSE!',
    userId: 12345
  },
  header: {
    'Authorization': 'Bearer your-token'
  }
})

// 监听消息
sseClient.onMessage((event) => {
  console.log('收到消息:', event.data)
  // event.data - 解析后的数据
  // event.raw - 原始SSE数据
  // event.event - SSE事件类型
})

// 监听错误
sseClient.onError((error) => {
  console.error('连接错误:', error)
})

// 监听连接状态
sseClient.onOpen(() => {
  console.log('SSE连接已建立')
})

sseClient.onClose(() => {
  console.log('SSE连接已关闭')
})
```

### 3. AI对话完整示例

基于真实塔罗AI项目的实现方案：

```vue
<template>
  <view class="chat-container">
    <!-- 消息列表 -->
    <scroll-view class="messages" scroll-y :scroll-top="scrollTop">
      <view v-for="msg in messages" :key="msg.id" class="message" :class="msg.type">
        <view class="avatar">{{ msg.type === 'user' ? '👤' : '🤖' }}</view>
        <view class="content">
          <text>{{ msg.content }}</text>
          <view class="time">{{ msg.time }}</view>
        </view>
      </view>
      
      <!-- 流式输出显示 -->
      <view v-if="streamingContent" class="message ai streaming">
        <view class="avatar">🤖</view>
        <view class="content">
          <text>{{ streamingContent }}</text>
          <text class="cursor">|</text>
        </view>
      </view>
    </scroll-view>
    
    <!-- 输入区域 -->
    <view class="input-area">
      <input 
        v-model="inputText" 
        class="input"
        placeholder="输入你的问题..."
        :disabled="isConnecting"
        @confirm="sendMessage"
      />
      <button 
        class="send-btn" 
        :disabled="!inputText.trim() || isConnecting"
        @click="sendMessage"
      >
        {{ isConnecting ? '发送中...' : '发送' }}
      </button>
    </view>
  </view>
</template>

<script>
import { createSSEClient } from '@/uni_modules/uni-sse-client/js_sdk/index.js'

export default {
  data() {
    return {
      messages: [
        {
          id: 1,
          type: 'ai',
          content: '你好！我是AI助手，有什么可以帮你的吗？',
          time: this.formatTime(new Date())
        }
      ],
      inputText: '',
      streamingContent: '',
      isConnecting: false,
      scrollTop: 0,
      sseClient: null
    }
  },
  
  mounted() {
    this.initSSEClient()
  },
  
  beforeDestroy() {
    if (this.sseClient) {
      this.sseClient.close()
    }
  },
  
  methods: {
    /**
     * 初始化SSE客户端
     */
    initSSEClient() {
      this.sseClient = createSSEClient({
        timeout: 60000,
        heartbeatTimeout: 30000,
        maxRetryCount: 3
      })
      
      // 连接打开事件
      this.sseClient.onOpen(() => {
        console.log('SSE连接已建立')
        this.isConnecting = true
      })
      
      // 消息接收事件
      this.sseClient.onMessage((event) => {
        console.log('收到SSE消息:', event)
        
        // 处理不同格式的数据
        let content = ''
        if (event.data && typeof event.data === 'object') {
          // JSON格式数据（如OpenAI格式）
          content = event.data.choices?.[0]?.delta?.content || 
                   event.data.content || 
                   event.data.text || 
                   JSON.stringify(event.data)
        } else if (typeof event.data === 'string') {
          content = event.data
        }
        
        if (content) {
          this.streamingContent += content
          this.scrollToBottom()
        }
      })
      
      // 连接错误事件
      this.sseClient.onError((error) => {
        console.error('SSE连接错误:', error)
        this.isConnecting = false
        
        uni.showToast({
          title: '连接失败，请重试',
          icon: 'none',
          duration: 2000
        })
      })
      
      // 连接关闭事件
      this.sseClient.onClose(() => {
        console.log('SSE连接已关闭')
        this.isConnecting = false
        
        // 如果有流式内容，添加到消息列表
        if (this.streamingContent.trim()) {
          this.messages.push({
            id: Date.now(),
            type: 'ai',
            content: this.streamingContent,
            time: this.formatTime(new Date())
          })
          this.streamingContent = ''
          this.scrollToBottom()
        }
      })
    },
    
    /**
     * 发送消息
     */
    async sendMessage() {
      const message = this.inputText.trim()
      if (!message || this.isConnecting) return
      
      // 添加用户消息到列表
      this.messages.push({
        id: Date.now(),
        type: 'user',
        content: message,
        time: this.formatTime(new Date())
      })
      
      this.inputText = ''
      this.streamingContent = ''
      this.scrollToBottom()
      
      try {
        // 调用AI接口 - 这里使用你的实际API地址
        await this.sseClient.connect('https://your-ai-api.com/chat/stream', {
          method: 'POST',
          data: {
            message: message,
            stream: true,
            // 其他必要参数，如模型配置等
          },
          header: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer your-api-key', // 如果需要认证
          }
        })
      } catch (error) {
        console.error('发送消息失败:', error)
        this.isConnecting = false
        
        uni.showModal({
          title: '发送失败',
          content: '请检查网络连接或API配置',
          showCancel: false
        })
      }
    },
    
    /**
     * 滚动到底部
     */
    scrollToBottom() {
      this.$nextTick(() => {
        this.scrollTop = 999999
      })
    },
    
    /**
     * 格式化时间
     */
    formatTime(date) {
      return date.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit'
      })
    }
  }
}
</script>

<style scoped>
.chat-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #f5f5f5;
}

.messages {
  flex: 1;
  padding: 20rpx;
}

.message {
  display: flex;
  margin-bottom: 30rpx;
  animation: slideIn 0.3s ease-out;
}

.message.user {
  flex-direction: row-reverse;
}

.message.ai .content {
  background: #fff;
  margin-left: 20rpx;
}

.message.user .content {
  background: #007aff;
  color: #fff;
  margin-right: 20rpx;
}

.message.streaming .content {
  border: 1px dashed #007aff;
  background: #f0f9ff;
}

.avatar {
  width: 60rpx;
  height: 60rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  background: #f0f0f0;
  border-radius: 50%;
  flex-shrink: 0;
}

.content {
  max-width: 70%;
  padding: 20rpx;
  border-radius: 20rpx;
  position: relative;
}

.time {
  font-size: 20rpx;
  opacity: 0.6;
  margin-top: 10rpx;
}

.cursor {
  animation: blink 1s infinite;
  font-weight: bold;
  color: #007aff;
}

.input-area {
  display: flex;
  padding: 20rpx;
  background: #fff;
  border-top: 1px solid #eee;
}

.input {
  flex: 1;
  padding: 20rpx;
  border: 1px solid #ddd;
  border-radius: 10rpx;
  margin-right: 20rpx;
  background: #fafafa;
}

.send-btn {
  padding: 20rpx 40rpx;
  background: #007aff;
  color: #fff;
  border: none;
  border-radius: 10rpx;
  font-size: 28rpx;
}

.send-btn:disabled {
  background: #d9d9d9;
  color: #999;
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateY(20rpx);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0; }
}
</style>
```

## API文档

### createSSEClient(options)

创建SSE客户端实例

**参数:**
- `options.timeout` (Number): 连接超时时间，默认60000ms
- `options.heartbeatTimeout` (Number): 心跳超时时间，默认30000ms
- `options.maxRetryCount` (Number): 最大重试次数，默认3次

**返回:** SSEClient实例

### client.connect(url, options)

建立SSE连接

**参数:**
- `url` (String): 请求地址
- `options.method` (String): 请求方法，默认'POST'
- `options.data` (Object): 请求数据
- `options.header` (Object): 请求头

**返回:** Promise

### 事件监听

- `client.onMessage(callback)` - 监听消息事件
- `client.onError(callback)` - 监听错误事件
- `client.onOpen(callback)` - 监听连接打开事件
- `client.onClose(callback)` - 监听连接关闭事件

### 连接控制

- `client.close()` - 主动关闭连接
- `client.getReadyState()` - 获取连接状态

## 平台兼容性

| 平台 | 支持状态 | 技术方案 | 备注 |
|------|----------|----------|------|
| 微信小程序 | ✅ 完全支持 | uni.request + enableChunked | 经过塔罗项目实战验证 |
| H5 | ✅ 完全支持 | fetch + ReadableStream | 支持所有现代浏览器 |
| 支付宝小程序 | ✅ 完全支持 | uni.request + enableChunked | 同微信小程序方案 |
| APP-VUE | ✅ 完全支持 | 原生网络请求 | 性能优异 |
| APP-NVUE | ✅ 完全支持 | 原生网络请求 | 性能优异 |
| QQ小程序 | ✅ 完全支持 | uni.request + enableChunked | 同微信小程序方案 |
| 百度小程序 | ✅ 完全支持 | uni.request + enableChunked | 同微信小程序方案 |

## 最佳实践

### 1. 服务端配置

确保你的服务端正确设置SSE响应头：

```javascript
// Node.js Express示例
app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('Access-Control-Allow-Origin', '*');
  
  // 发送SSE数据
  res.write(`data: ${JSON.stringify({ content: 'Hello' })}\n\n`);
})
```

### 2. 错误处理

```javascript
sseClient.onError((error) => {
  console.error('SSE错误:', error);
  
  // 根据错误类型进行处理
  if (error.message.includes('timeout')) {
    // 超时处理
    uni.showToast({ title: '连接超时，请重试', icon: 'none' });
  } else if (error.message.includes('network')) {
    // 网络错误处理
    uni.showToast({ title: '网络异常，请检查网络', icon: 'none' });
  }
});
```

### 3. 资源清理

```javascript
// 页面销毁时记得关闭连接
onUnmounted(() => {
  if (sseClient) {
    sseClient.close();
  }
});
```

## 注意事项

1. **服务器配置**: 确保服务端支持SSE并正确设置Content-Type为`text/event-stream`
2. **跨域问题**: H5环境注意配置CORS
3. **小程序域名**: 小程序需要在后台配置request合法域名
4. **数据格式**: 建议使用标准SSE格式 `data: {...}`
5. **连接管理**: 及时关闭不需要的连接，避免资源浪费

## 常见问题

**Q: 微信小程序中无法接收到流式数据？**
A: 确保服务端正确设置了分块传输编码(chunked)，并检查小程序后台域名配置。

**Q: H5环境下连接失败？**
A: 检查是否存在跨域问题，确保服务端设置了正确的CORS头。

**Q: 如何处理连接断开重连？**
A: 插件内置了重试机制，可通过`maxRetryCount`参数配置重试次数。

**Q: 支持哪些AI服务？**
A: 支持所有标准SSE协议的AI服务，如OpenAI、Claude、文心一言等。

## 技术支持

- GitHub: [uni-sse-client](https://github.com/dingxii/uni-sse-client)
- 问题反馈: [Issues](https://github.com/dingxii/uni-sse-client/issues)
- 作者邮箱: your.email@example.com

## 开源协议

MIT License

---

基于真实塔罗AI项目验证，让你的uni-app应用轻松支持流式通信！
