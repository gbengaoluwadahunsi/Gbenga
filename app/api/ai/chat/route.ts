import { NextRequest, NextResponse } from "next/server"
import { PROFILE, PRODUCTS, ROLES, CAPABILITIES, STACK, STATS } from "@/lib/portfolio"

const has = (m: string, re: RegExp) => re.test(m)

/** Deterministic fallback, used when no LLM key is configured or the request fails. */
function ruleBasedReply(message: string): string {
  const m = message.toLowerCase()
  const featured = PRODUCTS.filter((p) => p.featured)

  if (has(m, /\b(name|called)\b/)) {
    return `His name is ${PROFILE.name}, a ${PROFILE.role}.`
  }

  if (has(m, /\b(available|availability|hire|hiring|contact|email|reach)\b/)) {
    return `${PROFILE.availability}. You can reach him at ${PROFILE.email} or through the contact form on this page.`
  }

  if (has(m, /\b(projects?|work|built|build|ship(ped)?|launch(ed)?|products?|portfolio)\b/)) {
    return `Gbenga has ${PRODUCTS.length} products live. Featured:\n\n${featured
      .map((p) => `• ${p.title}${p.kicker ? ` (${p.kicker})` : ""} - ${p.summary.split(". ")[0].replace(/\.$/, "")}`)
      .join("\n")}`
  }

  if (has(m, /\b(skills?|technolog(y|ies)|tech|stack|expertise|tools?|languages?|frameworks?)\b/)) {
    return `Stack: ${STACK.join(", ")}.\n\n${CAPABILITIES.map((c) => `▸ ${c.title}: ${c.stack.join(", ")}`).join("\n")}`
  }

  if (has(m, /\b(experience|roles?|jobs?|career|companies|company|cto)\b/)) {
    return `Career so far:\n${ROLES.map((r) => `• ${r.title}, ${r.org} (${r.period})`).join("\n")}`
  }

  if (has(m, /\b(ai|ml|machine learning|llm|generative|rag)\b/)) {
    const ai = CAPABILITIES.find((c) => c.title === "AI Engineering")
    const aiProducts = PRODUCTS.filter((p) => p.tags.some((t) => /ai|rag|llm|tts|ocr/i.test(t)))
    return `${ai?.summary} Focus areas: ${ai?.stack.join(", ")}.\n\nAI products: ${aiProducts.map((p) => p.title).join(", ")}.`
  }

  if (has(m, /\b(hi|hello|hey)\b/)) {
    return `Hey! I'm ${PROFILE.firstName}'s portfolio assistant. Ask about his products, stack, experience, or availability.`
  }

  return `${PROFILE.name} is a ${PROFILE.role}. ${PROFILE.positioning}\n\nAsk me about his products (e.g. ${featured
    .slice(0, 3)
    .map((p) => p.title)
    .join(", ")}), stack, experience, or availability.`
}

function buildContext(): string {
  return [
    `PROFILE: ${PROFILE.name}, ${PROFILE.role}. ${PROFILE.positioning} ${PROFILE.availability}. Email: ${PROFILE.email}.`,
    `STATS: ${STATS.map((s) => `${s.value} ${s.label}`).join("; ")}`,
    "\nPRODUCTS:",
    ...PRODUCTS.map(
      (p) => `- ${p.title}${p.kicker ? ` (${p.kicker})` : ""}${p.featured ? " [featured]" : ""}: ${p.summary} [${p.tags.join(", ")}] ${p.href}`,
    ),
    "\nEXPERIENCE:",
    ...ROLES.map((r) => `- ${r.title} at ${r.org} (${r.period})${r.current ? " — current" : ""}: ${r.impact}`),
    "\nCAPABILITIES:",
    ...CAPABILITIES.map((c) => `- ${c.title}: ${c.summary} [${c.stack.join(", ")}]`),
    `\nSTACK: ${STACK.join(", ")}`,
  ].join("\n")
}

/** OpenAI-compatible chat API (Groq by default). Returns null on any failure. */
async function llmReply(message: string): Promise<string | null> {
  const apiKey = process.env.LLM_API_KEY || process.env.GROQ_API_KEY
  if (!apiKey) return null

  const baseUrl = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1"
  const model = process.env.LLM_MODEL || "openai/gpt-oss-120b"

  const system =
    `You are the portfolio assistant for ${PROFILE.name}, a ${PROFILE.role}. ` +
    "Answer questions about Gbenga concisely and accurately using ONLY the context below. " +
    "Speak about Gbenga in the third person. Keep replies short — a few sentences or a tight list. " +
    "Use plain text only — no markdown, no asterisks, no hashtags, no bullet symbols. " +
    "Separate list items with line breaks. Use a dash and a space to start each item. " +
    "If a question is unrelated to Gbenga or his work, politely steer back to his products, skills, or experience. " +
    "Never invent facts not present in the context.\n\n" +
    buildContext()

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      cache: "no-store",
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 1000,
        messages: [
          { role: "system", content: system },
          { role: "user", content: message },
        ],
      }),
    })
    if (!res.ok) {
      console.error("LLM request failed:", res.status, await res.text().catch(() => ""))
      return null
    }
    const data = await res.json()
    return data?.choices?.[0]?.message?.content?.trim() || null
  } catch (err) {
    console.error("LLM request error:", err)
    return null
  }
}

export async function POST(request: NextRequest) {
  try {
    const { message } = await request.json()

    if (!message || !String(message).trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 })
    }

    const fromLLM = await llmReply(message)
    const reply = fromLLM ?? ruleBasedReply(message)

    return NextResponse.json({ reply, source: fromLLM ? "llm" : "rules" })
  } catch (error) {
    console.error("AI chat error:", error)
    return NextResponse.json({ error: "Failed to process message" }, { status: 500 })
  }
}
