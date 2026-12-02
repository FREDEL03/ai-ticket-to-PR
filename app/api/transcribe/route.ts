import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

const MAX_AUDIO_SIZE = 10 * 1024 * 1024;
const ALLOWED_AUDIO_TYPES = ["audio/webm", "audio/mp4", "audio/ogg", "audio/wav"];

export async function POST(request: Request) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: "Gemini API key is not configured." },
        { status: 500 }
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json({ error: "Invalid form data." }, { status: 400 });
    }
    const audio = formData.get("audio");

    if (!(audio instanceof File) || audio.size === 0) {
      return NextResponse.json(
        { error: "No audio recording provided." },
        { status: 400 }
      );
    }

    if (audio.size > MAX_AUDIO_SIZE) {
      return NextResponse.json(
        { error: "Audio recording must not exceed 10 MB." },
        { status: 413 }
      );
    }

    // Browsers send e.g. "audio/webm;codecs=opus"; strip the parameters before checking.
    const mimeType = (audio.type || "audio/webm").split(";")[0].trim();
    if (!ALLOWED_AUDIO_TYPES.includes(mimeType)) {
      return NextResponse.json(
        { error: "Unsupported audio format." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
    });

    const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const buffer = Buffer.from(await audio.arrayBuffer());

    const response = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType,
                data: buffer.toString("base64"),
              },
            },
            {
              text: "Transcribe the spoken words in this audio exactly. Return only the transcribed text, nothing else. No explanation.",
            },
          ],
        },
      ],
    });

    return NextResponse.json({
      text: (response.text || "").trim(),
    });
  } catch (err) {
    console.error("Transcribe error:", err);
    return NextResponse.json(
      { error: "Voice transcription failed. Please try again." },
      { status: 500 }
    );
  }
}
