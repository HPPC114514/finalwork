import { type Connection, type ConnectionContext, Server, type WSMessage } from 'partyserver';

const MAX_MESSAGE_LENGTH = 500;
const HISTORY_LIMIT = 50;
const PREVIEW_LIMIT = 120;

export interface ChatConnectionState {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'buyer' | 'seller';
}

type ChatMessageRow = {
  id: string;
  sender_id: string;
  sender_username: string;
  sender_display_name: string;
  sender_avatar_url: string | null;
  content: string;
  created_at: string;
};

export interface ChatMessageRecord {
  id: string;
  senderUsername: string;
  senderDisplayName: string;
  senderAvatarUrl: string | null;
  content: string;
  createdAt: string;
}

function mapMessage(row: ChatMessageRow): ChatMessageRecord {
  return {
    id: row.id,
    senderUsername: row.sender_username,
    senderDisplayName: row.sender_display_name,
    senderAvatarUrl: row.sender_avatar_url,
    content: row.content,
    createdAt: row.created_at,
  };
}

function decodeHeader(value: string | null, fallback = ''): string {
  if (!value) return fallback;
  try {
    return decodeURIComponent(value);
  } catch {
    return fallback;
  }
}

export class ChatRoom extends Server<Env> {
  static options = { hibernate: true };

  onStart(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        sender_id TEXT NOT NULL,
        sender_username TEXT NOT NULL,
        sender_display_name TEXT NOT NULL,
        sender_avatar_url TEXT,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
    `);
  }

  private async clearUnread(role: 'buyer' | 'seller'): Promise<void> {
    const column = role === 'buyer' ? 'buyer_unread' : 'seller_unread';
    await this.env.DB.prepare(`UPDATE chat_threads SET ${column} = 0 WHERE id = ?`).bind(this.name).run();
  }

  async onConnect(connection: Connection<ChatConnectionState>, ctx: ConnectionContext): Promise<void> {
    const headers = ctx.request.headers;
    const userId = headers.get('x-chat-user-id');
    const username = headers.get('x-chat-username');
    const role = headers.get('x-chat-role');
    if (!userId || !username || (role !== 'buyer' && role !== 'seller')) {
      connection.close(1008, 'Unauthorized');
      return;
    }

    const state: ChatConnectionState = {
      userId,
      username,
      displayName: decodeHeader(headers.get('x-chat-display-name'), username),
      avatarUrl: decodeHeader(headers.get('x-chat-avatar-url')) || null,
      role,
    };
    connection.setState(state);

    const rows = this.ctx.storage.sql
      .exec<ChatMessageRow>(
        'SELECT id, sender_id, sender_username, sender_display_name, sender_avatar_url, content, created_at FROM messages ORDER BY created_at DESC LIMIT ?',
        HISTORY_LIMIT,
      )
      .toArray()
      .reverse();
    connection.send(JSON.stringify({ type: 'history', messages: rows.map(mapMessage) }));

    try {
      await this.clearUnread(role);
    } catch {
      console.warn(JSON.stringify({ level: 'warn', message: '清理私聊未读失败', threadId: this.name }));
    }
  }

  async onMessage(connection: Connection<ChatConnectionState>, rawMessage: WSMessage): Promise<void> {
    const state = connection.state;
    if (!state) {
      connection.close(1008, 'Unauthorized');
      return;
    }
    if (typeof rawMessage !== 'string') return;

    let payload: { type?: unknown; content?: unknown };
    try {
      payload = JSON.parse(rawMessage) as { type?: unknown; content?: unknown };
    } catch {
      connection.send(JSON.stringify({ type: 'error', message: '消息格式无效' }));
      return;
    }

    if (payload.type === 'read') {
      await this.clearUnread(state.role);
      return;
    }
    if (payload.type !== 'send') return;

    const content = typeof payload.content === 'string' ? payload.content.trim() : '';
    if (!content) {
      connection.send(JSON.stringify({ type: 'error', message: '消息内容不能为空' }));
      return;
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
      connection.send(JSON.stringify({ type: 'error', message: `单条消息最多 ${MAX_MESSAGE_LENGTH} 字` }));
      return;
    }

    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    this.ctx.storage.sql.exec(
      `INSERT INTO messages (id, sender_id, sender_username, sender_display_name, sender_avatar_url, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      state.userId,
      state.username,
      state.displayName,
      state.avatarUrl,
      content,
      createdAt,
    );

    const record: ChatMessageRecord = {
      id,
      senderUsername: state.username,
      senderDisplayName: state.displayName,
      senderAvatarUrl: state.avatarUrl,
      content,
      createdAt,
    };
    this.broadcast(JSON.stringify({ type: 'message', message: record }));

    const peerRole: 'buyer' | 'seller' = state.role === 'buyer' ? 'seller' : 'buyer';
    let peerOnline = false;
    for (const conn of this.getConnections<ChatConnectionState>()) {
      if (conn.state?.role === peerRole) {
        peerOnline = true;
        break;
      }
    }

    const preview = content.length > PREVIEW_LIMIT ? `${content.slice(0, PREVIEW_LIMIT)}…` : content;
    const peerUnreadCol = peerRole === 'buyer' ? 'buyer_unread' : 'seller_unread';
    const selfUnreadCol = state.role === 'buyer' ? 'buyer_unread' : 'seller_unread';
    try {
      await this.env.DB.prepare(
        `UPDATE chat_threads
         SET last_message = ?, last_message_at = ?, updated_at = ?,
             ${selfUnreadCol} = 0,
             ${peerUnreadCol} = ${peerOnline ? '0' : `${peerUnreadCol} + 1`}
         WHERE id = ?`,
      )
        .bind(preview, createdAt, createdAt, this.name)
        .run();
    } catch {
      console.warn(JSON.stringify({ level: 'warn', message: '更新私聊会话摘要失败', threadId: this.name }));
    }
  }
}
