/**
 * uni-sse-client 跨端SSE流式通信插件
 * 基于你的塔罗项目SSE实现，适配uni-app多端环境
 * @version 1.0.0
 * @author dingxii
 * @license MIT
 */

import { getLines, getMessages } from './parser.js';

// 常量定义
const DEFAULT_RETRY_INTERVAL = 1000;
const RETRY_BACKOFF_MULTIPLIER = 1.5;

/**
 * 基于你项目优化的SSE客户端
 * 适配微信小程序环境的真实流式处理
 */
class SSEClient {
  constructor(options = {}) {
    this.timeout = options.timeout || 60000;
    this.heartbeatTimeout = options.heartbeatTimeout || 30000;
    this.maxRetryCount = options.maxRetryCount || 3;
    
    this.requestTask = null;
    this.heartbeatTimer = null;
    this.timeoutTimer = null;
    this.retryCount = 0;
    this.isFailed = false;
    this.isConnected = false;
    
    // 回调函数
    this.onMessageCallback = null;
    this.onErrorCallback = null;
    this.onOpenCallback = null;
    this.onCloseCallback = null;
    
    // 检测运行环境
    this.environment = this._detectEnvironment();
    
    // 初始化数据处理器（基于你项目的解析逻辑）
    const onLine = getMessages(() => {}, () => {}, (line) => {
      this.onMessageCallback && this.onMessageCallback({
        type: 'message',
        data: line.data,
        raw: line,
        event: line.event || 'message'
      });
    });
    this.onChunk = getLines(onLine);
  }

  /**
   * 检测当前运行环境
   */
  _detectEnvironment() {
    // #ifdef H5
    return 'h5';
    // #endif
    // #ifdef MP-WEIXIN
    return 'mp-weixin';
    // #endif
    // #ifdef MP-ALIPAY
    return 'mp-alipay';
    // #endif
    // #ifdef APP-PLUS
    return 'app-plus';
    // #endif
    return 'unknown';
  }

  /**
   * 连接SSE服务（基于你项目的connect逻辑）
   */
  connect(url, options = {}) {
    const {
      method = 'POST',
      data = {},
      header = {}
    } = options;

    return new Promise((resolve, reject) => {
      // 重置重试计数
      this.retryCount = 0;
      
      if (this.environment === 'h5') {
        this._connectH5(url, { method, data, header }, resolve, reject);
      } else {
        this._doRequest({
          url: url,
          method: method,
          body: data,
          headers: header
        }, resolve, reject);
      }
    });
  }

  /**
   * H5环境SSE连接
   */
  async _connectH5(url, { method, data, header }, resolve, reject) {
    try {
      const response = await fetch(url, {
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
          'Cache-Control': 'no-cache',
          ...header
        },
        body: JSON.stringify(data)
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      if (!response.body) {
        throw new Error('流式响应不支持');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      this.isConnected = true;
      this.onOpenCallback && this.onOpenCallback();
      resolve('H5 SSE连接已建立');

      const readStream = async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();

            if (done) {
              this.isConnected = false;
              this.onCloseCallback && this.onCloseCallback();
              break;
            }

            const chunk = decoder.decode(value, { stream: true });
            buffer += chunk;

            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              if (line.trim()) {
                this._processSSELine(line);
              }
            }
          }
        } catch (error) {
          this.onErrorCallback && this.onErrorCallback(error);
        } finally {
          reader.releaseLock();
        }
      };

      readStream();
    } catch (error) {
      this.onErrorCallback && this.onErrorCallback(error);
      reject(error);
    }
  }

  /**
   * 处理SSE数据行
   */
  _processSSELine(line) {
    if (line.startsWith('data: ')) {
      const data = line.substring(6);
      if (data.trim() === '[DONE]') {
        this.close();
        return;
      }
      
      try {
        const jsonData = JSON.parse(data);
        this.onMessageCallback && this.onMessageCallback({
          data: jsonData,
          raw: line
        });
      } catch (e) {
        this.onMessageCallback && this.onMessageCallback({
          data: data,
          raw: line
        });
      }
    } else if (line.trim()) {
      this.onMessageCallback && this.onMessageCallback({
        data: line,
        raw: line
      });
    }
  }

  /**
   * 执行请求并处理超时、心跳等（基于你项目的doRequest方法）
   */
  _doRequest({ body, url, headers, method }, resolve, reject) {
    console.log(`🔄 开始SSE连接，重试次数: ${this.retryCount}/${this.maxRetryCount}`);
    this.isFailed = false;

    // 设置请求超时
    if (this.timeout) {
      this.timeoutTimer = setTimeout(() => {
        this.close();
        this._retry({ body, url, headers, method }, resolve, reject);
        console.warn('⏰ SSE请求超时，主动断开连接');
      }, this.timeout);
    }

    this.requestTask = uni.request({
      url: url,
      method,
      header: {
        Accept: 'text/event-stream',
        ...headers,
      },
      data: body,
      enableChunked: true,
      responseType: 'arraybuffer',
      success: (res) => {
        if (!res) return;
        if (res.data instanceof ArrayBuffer) {
          this._listener(res);
        }
      },
      fail: (error) => {
        this.onErrorCallback && this.onErrorCallback(error);
        this._retry({ body, url, headers, method }, resolve, reject);
        this.isFailed = true;
      },
      complete: () => {
        this._clearTimers();
        if (!this.isFailed) {
          this.onCloseCallback && this.onCloseCallback();
        }
      },
    });

    this.requestTask.onChunkReceived(this._listener.bind(this));
    this.isConnected = true;
    this.onOpenCallback && this.onOpenCallback(this.requestTask);
    resolve && resolve('SSE连接已建立');

    // 设置心跳超时
    if (this.heartbeatTimeout) {
      this._resetHeartbeat({ body, url, headers, method }, resolve, reject);
    }
  }

  /**
   * 数据监听回调，收到数据时重置心跳（基于你项目逻辑）
   */
  _listener({ data }) {
    if (this.heartbeatTimeout) {
      this._resetHeartbeat();
    }
    
    // 使用插件的数据解析器处理接收到的数据
    if (data && this.onChunk) {
      try {
        this.onChunk(new Uint8Array(data));
      } catch (error) {
        console.error('处理SSE数据块失败:', error);
        this.onErrorCallback && this.onErrorCallback(error);
      }
    }
  }

  /**
   * 重置心跳定时器
   */
  _resetHeartbeat(params, resolve, reject) {
    if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
    
    if (this.heartbeatTimeout) {
      this.heartbeatTimer = setTimeout(() => {
        console.warn('💔 心跳超时，主动断开连接');
        this.close();
        if (params) {
          this._retry(params, resolve, reject);
        }
      }, this.heartbeatTimeout);
    }
  }

  /**
   * 重试连接
   */
  _retry(params, resolve, reject) {
    if (this.retryCount < this.maxRetryCount) {
      this.retryCount++;
      const delay = DEFAULT_RETRY_INTERVAL * Math.pow(RETRY_BACKOFF_MULTIPLIER, this.retryCount - 1);
      console.log(`🔄 ${delay}ms后进行第${this.retryCount}次重试`);
      
      setTimeout(() => {
        this._doRequest(params, resolve, reject);
      }, delay);
    } else {
      console.error('❌ 达到最大重试次数，连接失败');
      const error = new Error('达到最大重试次数');
      this.onErrorCallback && this.onErrorCallback(error);
      reject && reject(error);
    }
  }

  /**
   * 清除所有定时器
   */
  _clearTimers() {
    if (this.heartbeatTimer) clearTimeout(this.heartbeatTimer);
    if (this.timeoutTimer) clearTimeout(this.timeoutTimer);
  }

  /**
   * 设置消息接收回调
   */
  onMessage(callback) {
    this.onMessageCallback = callback;
  }

  /**
   * 设置错误回调
   */
  onError(callback) {
    this.onErrorCallback = callback;
  }

  /**
   * 设置连接打开回调
   */
  onOpen(callback) {
    this.onOpenCallback = callback;
  }

  /**
   * 设置连接关闭回调
   */
  onClose(callback) {
    this.onCloseCallback = callback;
  }

  /**
   * 关闭连接
   */
  close() {
    this._clearTimers();
    if (this.requestTask) {
      this.requestTask.offChunkReceived && this.requestTask.offChunkReceived(this._listener);
      this.requestTask.abort && this.requestTask.abort();
    }
    this.isConnected = false;
    this.onCloseCallback && this.onCloseCallback();
  }

  /**
   * 获取连接状态
   */
  getReadyState() {
    return this.isConnected ? 1 : 0; // 1: OPEN, 0: CLOSED
  }
}

/**
 * 创建SSE客户端实例
 * @param {Object} options 配置选项
 * @returns {SSEClient} SSE客户端实例
 */
export function createSSEClient(options = {}) {
  return new SSEClient(options);
}

/**
 * 快速发起流式请求
 * @param {string} url 请求地址
 * @param {Object} options 请求配置
 * @returns {Promise<SSEClient>} SSE客户端实例
 */
export function streamRequest(url, options = {}) {
  const client = createSSEClient(options.clientOptions);
  
  return new Promise((resolve, reject) => {
    client.connect(url, {
      method: options.method || 'POST',
      data: options.data || {},
      header: options.headers || {}
    }).then(() => {
      resolve(client);
    }).catch(reject);
  });
}

// 兼容你项目中的ChatSSEClient命名
export const ChatSSEClient = SSEClient;

// 默认导出
export default {
  createSSEClient,
  streamRequest,
  SSEClient,
  ChatSSEClient
};
