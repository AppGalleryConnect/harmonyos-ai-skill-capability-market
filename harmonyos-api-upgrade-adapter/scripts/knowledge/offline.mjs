export function isKnowledgeOffline(env = process.env) {
  return env.HARMONYOS_KNOWLEDGE_OFFLINE === '1';
}
