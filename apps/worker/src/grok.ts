type GrokUsage = {
  model: string
  inputTokens: number
  outputTokens: number
  costTicks: number
}

type GrokResult = {
  text: string
  usage: GrokUsage
}

const apiKey = () => process.env.XAI_API_KEY || ''
const modelName = () => process.env.GROK_MODEL || 'grok-4.7'

const readUsage = (payload: Record<string, unknown>, model: string): GrokUsage => {
  const usage = (payload.usage || {}) as Record<string, unknown>
  return {
    model,
    inputTokens: Number(usage.input_tokens || usage.prompt_tokens || 0),
    outputTokens: Number(usage.output_tokens || usage.completion_tokens || 0),
    costTicks: Number(usage.cost_in_usd_ticks || 0),
  }
}

const readText = (payload: Record<string, unknown>) => {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) return payload.output_text
  const output = Array.isArray(payload.output) ? payload.output : []
  const chunks: string[] = []
  for (const item of output) {
    const content = (item as { content?: unknown }).content
    if (!Array.isArray(content)) continue
    for (const part of content) {
      const text = (part as { text?: string }).text
      if (text) chunks.push(text)
    }
  }
  if (chunks.length) return chunks.join('\n')
  const choices = payload.choices as { message?: { content?: string } }[] | undefined
  return choices?.[0]?.message?.content || ''
}

export const grokComplete = async (input: {
  cacheKey: string
  system: string
  user: string
}): Promise<GrokResult> => {
  if (!apiKey()) throw new Error('Missing XAI_API_KEY')
  const model = modelName()
  const response = await fetch('https://api.grok.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      prompt_cache_key: input.cacheKey,
      input: [
        { role: 'system', content: input.system },
        { role: 'user', content: input.user },
      ],
    }),
  })
  const payload = await response.json() as Record<string, unknown>
  if (!response.ok) {
    const error = payload.error as { message?: string } | string | undefined
    throw new Error(typeof error === 'string' ? error : error?.message || `Grok request failed (${response.status})`)
  }
  const text = readText(payload).trim()
  if (!text) throw new Error('Grok returned an empty response')
  return { text, usage: readUsage(payload, model) }
}

export const parseJsonBlock = <T>(text: string): T => {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const raw = (fenced ? fenced[1] : text).trim()
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('Grok did not return JSON')
  return JSON.parse(raw.slice(start, end + 1)) as T
}
