'use strict';

const SESSION_RETENTION_SECONDS = 3 * 60 * 60;

function createMemorySessionStore() {
  const sessionsById = new Map();
  const sessionsByToken = new Map();

  return {
    sessionsById,
    sessionsByToken,
    async create(session) {
      for (const [oldId, oldSession] of sessionsById) {
        if (oldSession.expiresAt + SESSION_RETENTION_SECONDS * 1000 <= session.createdAt) {
          sessionsById.delete(oldId);
          sessionsByToken.delete(oldSession.token);
        }
      }
      sessionsById.set(session.id, session);
      sessionsByToken.set(session.token, session);
    },
    async getById(id) {
      return sessionsById.get(id) || null;
    },
    async getByToken(token) {
      return sessionsByToken.get(token) || null;
    },
    async markProcessingIfPending(token, currentTime) {
      const session = sessionsByToken.get(token);
      if (!session || session.status !== 'pending' || session.expiresAt <= currentTime) {
        if (session && session.status === 'pending' && session.expiresAt <= currentTime) {
          session.status = 'expired';
        }
        return false;
      }
      session.status = 'processing';
      session.processingAt = currentTime;
      return true;
    },
    async save(session) {
      sessionsById.set(session.id, session);
      sessionsByToken.set(session.token, session);
    }
  };
}

function parseSession(value) {
  if (!value) return null;
  if (typeof value === 'string') return JSON.parse(value);
  return value;
}

function createUpstashSessionStore(redis, prefix = 'tenant-signing:') {
  if (!redis) throw new Error('An Upstash Redis client is required for cloud signing sessions.');

  const tokenKey = token => `${prefix}token:${token}`;
  const idKey = id => `${prefix}id:${id}`;
  const encode = session => JSON.stringify(session);
  const ttl = SESSION_RETENTION_SECONDS;

  return {
    async create(session) {
      await redis.set(tokenKey(session.token), encode(session), { ex: ttl });
      await redis.set(idKey(session.id), session.token, { ex: ttl });
    },
    async getById(id) {
      const token = await redis.get(idKey(id));
      if (!token) return null;
      return this.getByToken(String(token));
    },
    async getByToken(token) {
      return parseSession(await redis.get(tokenKey(token)));
    },
    async markProcessingIfPending(token, currentTime) {
      const script = [
        "local raw = redis.call('GET', KEYS[1])",
        'if not raw then return 0 end',
        'local session = cjson.decode(raw)',
        "if session.status ~= 'pending' then return 0 end",
        'if tonumber(session.expiresAt) <= tonumber(ARGV[1]) then',
        "  session.status = 'expired'",
        "  redis.call('SET', KEYS[1], cjson.encode(session), 'EX', ARGV[2])",
        '  return -1',
        'end',
        "session.status = 'processing'",
        'session.processingAt = tonumber(ARGV[1])',
        "redis.call('SET', KEYS[1], cjson.encode(session), 'EX', ARGV[2])",
        'return 1'
      ].join('\n');
      const result = await redis.eval(script, [tokenKey(token)], [String(currentTime), String(ttl)]);
      return Number(result) === 1;
    },
    async save(session) {
      await redis.set(tokenKey(session.token), encode(session), { ex: ttl });
      await redis.set(idKey(session.id), session.token, { ex: ttl });
    }
  };
}

module.exports = { createMemorySessionStore, createUpstashSessionStore };
