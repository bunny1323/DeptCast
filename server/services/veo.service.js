import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import axios from 'axios';

if (process.env.NODE_ENV !== 'production') {
  dotenv.config();
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export const generateVideoVeoAsync = async (prompt, targetDuration = 5, resolution = "1920x1080", referenceImageUrl = null) => {
    // Vertex AI / Gemini AI natively accepts aspectRatio like "16:9", "9:16", or "1:1".
    let aspectRatio = "16:9";
    if (resolution === "1080x1920") aspectRatio = "9:16";
    if (resolution === "1080x1080") aspectRatio = "1:1";

    const API_KEY = process.env.GEMINI_API_KEY;
    if (!API_KEY) {
        throw new Error("GEMINI_API_KEY is missing from environment variables.");
    }

    console.log(`[Google AI Studio - Veo] Starting generation. Duration: ${targetDuration}s, aspect ratio: ${aspectRatio}`);

    try {
        console.log(`[Google AI Studio - Veo] Initiating generation via Gemini API...`);

        // Note: The exact model name and endpoint for Veo in Google AI Studio
        // is typically 'veo-3.1-generate-preview' as of May 2026
        const modelName = "veo-3.1-generate-preview";

        const instanceData = { prompt: prompt };
        
        // If a reference image is provided, encode it for the generation request.
        if (referenceImageUrl) {
            const publicDir = path.join(__dirname, '..', 'public');
            const imagePath = path.join(publicDir, referenceImageUrl.replace(/^\//, ''));
            if (!fs.existsSync(imagePath)) {
                throw new Error("The project's reference image is not available on this server.");
            }
            const imageBuffer = fs.readFileSync(imagePath);
            const base64Data = imageBuffer.toString('base64');
            const ext = path.extname(imagePath).toLowerCase();
            const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';
            instanceData.image = { bytesBase64Encoded: base64Data, mimeType };
        }

        // POST to Gemini API
        const response = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:predictLongRunning`,
            {
                instances: [instanceData],
                parameters: {
                    aspectRatio: aspectRatio,
                    // durationSeconds: targetDuration
                }
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': API_KEY
                }
            }
        );

// Handle Long Running Operation (LRO) polling
if (response.data && response.data.name) {
    const operationName = response.data.name;
    console.log("[Google AI Studio - Veo] Generation operation created.");

    let isDone = false;
    let finalVideoUrl = null;
    let attempts = 0;
    const maxPollAttempts = 90;

    while (!isDone && attempts < maxPollAttempts) {
        await delay(10000); // Poll every 10 seconds

        const pollRes = await axios.get(
            `https://generativelanguage.googleapis.com/v1beta/${operationName}`,
            { headers: { 'x-goog-api-key': API_KEY } }
        );

        const op = pollRes.data;
        attempts += 1;

        if (op.done) {
            isDone = true;
            if (op.error) {
                throw new Error(`Veo Generation failed: ${op.error.message || JSON.stringify(op.error)}`);
            }

            // Extract Video URI from response
            finalVideoUrl = op.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri ||
                op.response?.videoUri ||
                op.response?.videos?.[0]?.uri ||
                op.response?.video_uri;

            // Handle Base64 output if Google AI Studio returns raw bytes instead of a URL
            if (!finalVideoUrl && (op.response?.bytesBase64 || op.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.bytesBase64)) {
                const b64 = op.response?.bytesBase64 || op.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.bytesBase64;
                const buffer = Buffer.from(b64, 'base64');
                const publicDir = path.join(__dirname, '..', 'public');
                const outputDir = path.join(publicDir, 'outputs');
                if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir);
                if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir);

                const filename = `veo-aistudio-${Date.now()}.mp4`;
                fs.writeFileSync(path.join(outputDir, filename), buffer);
                finalVideoUrl = `/outputs/${filename}`;
            }
        }
    }

    if (!finalVideoUrl) {
        if (!isDone) {
            throw new Error("Veo generation did not finish before the polling timeout.");
        }
        throw new Error("Veo completed but no video URI or bytes were found in the response.");
    }

    // DOWNLOAD STEP: Google AI Studio URLs are restricted. 
    // We must download them locally so ffmpeg can access them.
    if (finalVideoUrl.startsWith('http')) {
        console.log(`[Google AI Studio - Veo] Downloading video from restricted URL...`);
        try {
            const downloadRes = await axios.get(finalVideoUrl, {
                headers: { 'x-goog-api-key': API_KEY },
                responseType: 'arraybuffer'
            });

            const publicDir = path.join(__dirname, '..', 'public');
            const outputDir = path.join(publicDir, 'outputs');
            fs.mkdirSync(outputDir, { recursive: true });

            const filename = `veo-download-${Date.now()}-${Math.floor(Math.random() * 1000)}.mp4`;
            const localPath = path.join(outputDir, filename);
            fs.writeFileSync(localPath, Buffer.from(downloadRes.data));

            console.log(`[Google AI Studio - Veo] Downloaded to: ${localPath}`);
            return `/outputs/${filename}`;
        } catch (downloadError) {
            console.error("[Google AI Studio - Veo] Video download failed:", {
                status: downloadError.response?.status || null,
                error: downloadError.message
            });
            throw new Error("Veo generated a video, but it could not be downloaded for rendering.");
        }
    }

    console.log(`[Google AI Studio - Veo] Generation complete: ${finalVideoUrl}`);
    return finalVideoUrl;

} else {
    // Immediate response fallback
    let finalVideoUrl = response.data?.predictions?.[0]?.videoUri || response.data?.predictions?.[0]?.videos?.[0]?.uri;

    if (finalVideoUrl) {
        // Also download for immediate response
        if (finalVideoUrl.startsWith('http')) {
            const downloadRes = await axios.get(finalVideoUrl, {
                headers: { 'x-goog-api-key': API_KEY },
                responseType: 'arraybuffer'
            });
            const publicDir = path.join(__dirname, '..', 'public');
            const outputDir = path.join(publicDir, 'outputs');
            fs.mkdirSync(outputDir, { recursive: true });
            const filename = `veo-immediate-${Date.now()}.mp4`;
            fs.writeFileSync(path.join(outputDir, filename), Buffer.from(downloadRes.data));
            return `/outputs/${filename}`;
        }
        return finalVideoUrl;
    } else {
        throw new Error("Could not extract video URL from immediate response.");
    }
}

    } catch (error) {
    const status = error.response?.status || null;
    console.error("[Google AI Studio - Veo] Generation failed:", {
        status,
        errorType: error.name
    });
    throw new Error(
        status
            ? `Video generation failed (provider status ${status}).`
            : 'Video generation failed. Please try again.'
    );
}
};
