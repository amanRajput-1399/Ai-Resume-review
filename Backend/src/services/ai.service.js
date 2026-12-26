const { GoogleGenAI } = require("@google/genai")
const { z } = require("zod")
const { zodToJsonSchema } = require("zod-to-json-schema")
const fs = require("fs")

const ai = new GoogleGenAI({
    apiKey: process.env.GOOGLE_GENAI_API_KEY
})

const interviewReportSchema = z.object({
    matchScore: z.number().describe("A score between 0 and 100 indicating how well the candidate profile matches the job"),

    technicalQuestions: z.array(
        z.object({
            question: z.string(),
            intention: z.string(),
            answer: z.string()
        })
    ),

    behavioralQuestions: z.array(
        z.object({
            question: z.string(),
            intention: z.string(),
            answer: z.string()
        })
    ),

    skillGaps: z.array(
        z.object({
            skill: z.string(),
            severity: z.enum(["low", "medium", "high"])
        })
    ),

    preparationPlan: z.array(
        z.object({
            day: z.number(),
            focus: z.string(),
            tasks: z.array(z.string())
        })
    ),

    title: z.string()
})

// ============================
// GENERATE INTERVIEW REPORT
// ============================

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function callGeminiWithRetry(
    prompt,
    models = ["gemini-2.5-flash", "gemini-3.5-flash-lite"]
) {
    let lastError

    for (const model of models) {
        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                return await ai.models.generateContent({
                    model,
                    contents: prompt,
                    config: {
                        responseMimeType: "application/json"
                    }
                })
            } catch (error) {
                lastError = error
                const status = error?.status || error?.error?.code
                const isRetryable = status === 503 || status === 429 || status === 500

                if (!isRetryable || attempt === 3) {
                    break
                }

                await sleep(attempt * 1500)
            }
        }
    }

    throw lastError
}

async function generateInterviewReport({
    resume,
    selfDescription,
    jobDescription
}) {
    const prompt = `
Generate interview report in STRICT JSON format.

IMPORTANT:
Return ONLY valid JSON.

Use EXACT keys:
- title
- matchScore
- technicalQuestions
- behavioralQuestions
- skillGaps
- preparationPlan

technicalQuestions format:
[
 {
   "question": "",
   "intention": "",
   "answer": ""
 }
]

behavioralQuestions format:
[
 {
   "question": "",
   "intention": "",
   "answer": ""
 }
]

skillGaps format:
[
 {
   "skill": "",
   "severity": "low"
 }
]

preparationPlan format:
[
 {
   "day": 1,
   "focus": "",
   "tasks": ["", ""]
 }
]

Candidate Resume:
${resume}

Self Description:
${selfDescription}

Job Description:
${jobDescription}
`

    try {
        const response = await callGeminiWithRetry(prompt)
        const rawText = (response?.text || "")
            .replace(/^```json\s*/i, "")
            .replace(/^```\s*/i, "")
            .replace(/\s*```$/i, "")
            .trim()

        return JSON.parse(rawText)
    } catch (error) {
        console.log("AI ERROR => ", error)
        throw error
    }
}

// ============================
// GENERATE PDF FROM HTML
// ============================

async function getPuppeteer() {
    const mod = await import("puppeteer")
    return mod.default || mod
}

async function generatePdfFromHtml(htmlContent) {
    const isServerless = Boolean(
        process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME
    )
    const windowsChromePath =
        "C:/Program Files/Google/Chrome/Application/chrome.exe"

    let puppeteer
    let launchOptions

    if (isServerless) {
        const puppeteerCoreMod = await import("puppeteer-core")
        const chromiumMod = await import("@sparticuz/chromium")
        const chromium = chromiumMod.default || chromiumMod

        puppeteer = puppeteerCoreMod.default || puppeteerCoreMod
        launchOptions = {
            args: chromium.args,
            defaultViewport: chromium.defaultViewport,
            executablePath:
                process.env.PUPPETEER_EXECUTABLE_PATH ||
                (await chromium.executablePath()),
            headless: chromium.headless
        }
    } else {
        const puppeteerMod = await import("puppeteer")
        puppeteer = puppeteerMod.default || puppeteerMod
        launchOptions = {
            headless: true,
            args: [
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-gpu",
                "--disable-features=site-per-process"
            ]
        }

        if (process.env.PUPPETEER_EXECUTABLE_PATH) {
            launchOptions.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH
        } else if (fs.existsSync(windowsChromePath)) {
            launchOptions.executablePath = windowsChromePath
        }
    }

    const browser = await puppeteer.launch(launchOptions)

    try {
        const page = await browser.newPage()

        await page.setContent(htmlContent, {
            waitUntil: "networkidle0"
        })

        const pdfBuffer = await page.pdf({
            format: "A4",
            printBackground: true,
            margin: {
                top: "20mm",
                bottom: "20mm",
                left: "15mm",
                right: "15mm"
            }
        })

        return Buffer.from(pdfBuffer)
    } finally {
        if (browser) {
            await browser.close()
        }
    }
}

// ============================
// GENERATE RESUME PDF
// ============================

async function generateResumePdf({
    resume,
    selfDescription,
    jobDescription
}) {

    const resumePdfSchema = z.object({
        html: z.string()
    })

    const prompt = `
Generate a professional ATS friendly resume HTML.

Resume:
${resume}

Self Description:
${selfDescription}

Job Description:
${jobDescription}

Return only JSON with html field.
`

    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: zodToJsonSchema(resumePdfSchema),
        }
    })

    const jsonContent = JSON.parse(response.text)

    const pdfBuffer = await generatePdfFromHtml(
        jsonContent.html
    )

    return pdfBuffer
}

module.exports = {
    generateInterviewReport,
    generateResumePdf
}