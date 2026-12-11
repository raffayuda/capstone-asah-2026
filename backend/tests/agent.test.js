import assert from 'node:assert/strict'
import http from 'node:http'
import { after, describe, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.OPENROUTER_API_KEY = 'test-agent-key'
process.env.OPENROUTER_MODEL = 'mock/agent-model'
process.env.RAG_ENABLED = 'false'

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
                    id: 'call_water_1',
                    type: 'function',
                    function: {
                      name: 'get_water_quality_status',
                      arguments: JSON.stringify({}),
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
              content: `Status kualitas air terbaru terpantau baik (${parsedTool.ok ? 'data resmi tersedia' : 'tidak ada data'}).`,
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

const { respondToMessage } = await import('../src/lib/ai/chat.js')
const { chatCompletion } = await import('../src/lib/ai/openrouter.js')
const { executeAgentTool, getAgentTools } = await import('../src/lib/ai/tools.js')
const { prisma } = await import('../src/lib/prisma.js')

after(async () => {
  await prisma.$disconnect().catch(() => {})
  await new Promise((resolve) => mockServer.close(resolve))
})

describe('Agentic Tool-Calling Loop', () => {
  test('menjalankan loop Reason -> Tool Call -> Observe -> Final Reply', async () => {
    mode = 'tool_loop'
    upstreamRequests = []

    const result = await chatCompletion({
      model: 'mock/agent-model',
      messages: [{ role: 'user', content: 'Bagaimana status kualitas air depot hari ini?' }],
      tools: getAgentTools(),
      onToolCall: (name, args) => executeAgentTool(name, args, { channel: 'WEB' }),
    })

    assert.equal(upstreamRequests.length, 2)
    assert.ok(Array.isArray(upstreamRequests[0].tools) && upstreamRequests[0].tools.length >= 3)
    assert.deepEqual(result.toolCalls, [{ name: 'get_water_quality_status', ok: true }])
    assert.match(result.content, /Status kualitas air terbaru/)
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
    assert.equal(result.engine, 'langgraph')
  })

  test('respondToMessage menjalankan StateGraph LangGraph (prepare_context -> agent <-> tools -> END)', async () => {
    mode = 'tool_loop'
    upstreamRequests = []

    const result = await respondToMessage({
      text: 'Kualitas air RO hari ini aman gak ya?',
      history: [{ role: 'user', content: 'Halo min' }],
      classification: { available: true, label: 'informasi_umum' },
      context: { channel: 'WEB', allowOrderCreation: true, persistLog: false },
    })

    assert.equal(result.engine, 'langgraph')
    assert.equal(result.status, 'answered')
    assert.equal(upstreamRequests.length, 2)
    assert.equal(upstreamRequests[0].messages[0].role, 'system')
    assert.match(upstreamRequests[0].messages[0].content, /LANGGRAPH/i)
    assert.deepEqual(result.toolCalls, [{ name: 'get_water_quality_status', ok: true }])
    assert.match(result.reply, /Status kualitas air terbaru/)
  })
})
