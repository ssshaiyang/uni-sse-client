/**
 * SSE数据解析器
 * 基于gao-ChatSSEClient的parse.js，适配uni-app多端环境
 * @version 1.0.0
 */

/**
 * 从流中获取字节数据（H5环境使用）
 */
export async function getBytes(stream, onChunk) {
    const reader = stream.getReader();
    let result;
    while (!(result = await reader.read()).done) {
        onChunk(result.value);
    }
}

/**
 * 将数据块分解为行
 */
export function getLines(onLine) {
    let buffer;
    let position;
    let fieldLength;
    let discardTrailingNewline = false;
    
    return function onChunk(arr) {
        if (buffer === undefined) {
            buffer = arr;
            position = 0;
            fieldLength = -1;
        } else {
            buffer = concat(buffer, arr);
        }
        
        const bufLength = buffer.length;
        let lineStart = 0;
        
        while (position < bufLength) {
            if (discardTrailingNewline) {
                if (buffer[position] === 10) {
                    lineStart = ++position;
                }
                discardTrailingNewline = false;
            }
            
            let lineEnd = -1;
            for (; position < bufLength && lineEnd === -1; ++position) {
                switch (buffer[position]) {
                    case 58: // ':'
                        if (fieldLength === -1) {
                            fieldLength = position - lineStart;
                        }
                        break;
                    case 13: // '\r'
                        discardTrailingNewline = true;
                    case 10: // '\n'
                        lineEnd = position;
                        break;
                }
            }
            
            if (lineEnd === -1) {
                break;
            }
            
            onLine(buffer.subarray(lineStart, lineEnd), fieldLength);
            lineStart = position;
            fieldLength = -1;
        }
        
        if (lineStart === bufLength) {
            buffer = undefined;
        } else if (lineStart !== 0) {
            buffer = buffer.subarray(lineStart);
            position -= lineStart;
        }
    };
}

/**
 * 解析SSE消息
 */
export function getMessages(onId, onRetry, onMessage) {
    let message = newMessage();
    let decoder;

    // 根据环境选择解码器
    // #ifdef MP-WEIXIN || MP-ALIPAY
    decoder = {
        decode(arraybuffer) {
            return decodeURIComponent(escape(String.fromCharCode(...arraybuffer)))
        }
    };
    // #endif

    // #ifdef APP-PLUS || H5
    decoder = new TextDecoder();
    // #endif
    
    // 兜底方案
    if (!decoder) {
        try {
            decoder = new TextDecoder();
        } catch (e) {
            decoder = {
                decode(arraybuffer) {
                    return decodeURIComponent(escape(String.fromCharCode(...arraybuffer)))
                }
            };
        }
    }

    return function onLine(line, fieldLength) {
        if (line.length === 0) {
            // 空行表示消息结束
            onMessage && onMessage(message);
            message = newMessage();
        } else if (fieldLength > 0) {
            const field = decoder.decode(line.subarray(0, fieldLength));
            const valueOffset = fieldLength + (line[fieldLength + 1] === 32 ? 2 : 1);
            const value = decoder.decode(line.subarray(valueOffset));
            
            switch (field) {
                case 'data':
                    message.data = message.data
                        ? message.data + '\n' + value
                        : value;
                    break;
                case 'event':
                    message.event = value;
                    break;
                case 'id':
                    onId && onId(message.id = value);
                    break;
                case 'retry':
                    const retry = parseInt(value, 10);
                    if (!isNaN(retry)) {
                        onRetry && onRetry(message.retry = retry);
                    }
                    break;
                default:
                    // 未知字段，尝试解析为普通数据
                    const msg = decoder.decode(line, { stream: true });
                    message.data = msg;
                    onMessage && onMessage(message);
                    break;
            }
        } else {
            // 没有字段分隔符的行，直接作为数据
            try {
                const msg = decoder.decode(line, { stream: true });
                message.data = msg;
                onMessage && onMessage(message);
            } catch (e) {
                console.warn('解析SSE行失败:', e);
            }
        }
    };
}

/**
 * 连接两个Uint8Array
 */
function concat(a, b) {
    const res = new Uint8Array(a.length + b.length);
    res.set(a);
    res.set(b, a.length);
    return res;
}

/**
 * 创建新的SSE消息对象
 */
function newMessage() {
    return {
        data: '',
        event: '',
        id: '',
        retry: undefined,
    };
}
