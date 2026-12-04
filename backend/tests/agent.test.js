import assert from 'node:assert/strict'
import http from 'node:http'
import { after, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.OPENROUTER_API_KEY = 'test-agent-key'
process.env.OPENROUTER_MODEL = 'mock/agent-model'

let mode = 'tool_loop'
let upstreamRequests = []

const mockServer = http.createServer(async (req, res) => {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
  upstreamRequests.push(payload)

  if (mode === 'reject_tools' && Array.isArray(payload.tools) && payload.tools.length > 0) {
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: { message: 'Model does not support tool use' } }))
    return
  }

  res.writeHead(200, { 'content-type': 'application/json' })

  if (mode === 'tool_loop') {
    const hasToolResult = Array.isArray(payload.messages) && payload.messages.some((m) => m.role === 'tool')
    if (!hasToolResult) {
      res.end(
        JSON.stringify({
          model: 'mock/agent-model',
          choices: [
            {
              message: {
                role: 'assistant',
                content: null,
                tool_calls: [
                  {
                    id: 'call_eta_1',
                    type: 'function',
                    function: {
                      name: 'estimate_delivery_eta',
                      arguments: JSON.stringify({ distanceKm: 4, quantity: 2, weather: 'Clear' }),
                    },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
        }),
      )
      return
    }

    const toolMsg = payload.messages.find((m) => m.role === 'tool')
    const parsedTool = JSON.parse(toolMsg.content)
    res.end(
      JSON.stringify({
        model: 'mock/agent-model',
        choices: [
          {
            message: {
              role: 'assistant',
              content: `Perkiraan tiba sekitar ${parsedTool.estimatedMinutes} menit.`,
            },
            finish_reason: 'stop',
          },
        ],
      }),
    )
    return
  }

  res.end(
    JSON.stringify({
      model: 'mock/agent-model',
      choices: [
        {
          message: { role: 'assistant', content: 'Jawaban fallback tanpa tools.' },
          finish_reason: 'stop',
        },
      ],
    }),
  )
})

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
const port = mockServer.address().port
process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${port}`

const { chatCompletion } = await import('../src/lib/ai/openrouter.js')
const { executeAgentTool, getAgentTools } = await import('../src/lib/ai/tools.js')

after(async () => {
  await new Promise((resolve) => mockServer.close(resolve))
})

describe('Agentic Tool-Calling Loop', () => {
  test('menjalankan loop Reason -> Tool Call -> Observe -> Final Reply', async () => {
    mode = 'tool_loop'
    upstreamRequests = []

    const result = await chatCompletion({
      model: 'mock/agent-model',
      messages: [{ role: 'user', content: 'Estimasi antar 4 km 2 galon berapa menit?' }],
      tools: getAgentTools(),
      onToolCall: (name, args) => executeAgentTool(name, args, { channel: 'WEB' }),
    })

    assert.equal(upstreamRequests.length, 2)
    assert.ok(Array.isArray(upstreamRequests[0].tools) && upstreamRequests[0].tools.length >= 4)
    assert.deepEqual(result.toolCalls, [{ name: 'estimate_delivery_eta', ok: true }])
    assert.match(result.content, /Perkiraan tiba sekitar \d+ menit\./)
  })

  test('fallback otomatis tanpa tools jika provider menolak parameter tools', async () => {
    mode = 'reject_tools'
    upstreamRequests = []

    const result = await chatCompletion({
      model: 'mock/agent-model',
      messages: [{ role: 'user', content: 'Halo' }],
      tools: getAgentTools(),
      onToolCall: (name, args) => executeAgentTool(name, args, { channel: 'WEB' }),
    })

    assert.equal(upstreamRequests.length, 2)
    assert.equal(result.content, 'Jawaban fallback tanpa tools.')
    assert.deepEqual(result.toolCalls, [])
  })
})
