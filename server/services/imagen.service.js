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

/**
 * Generate a reference image using Imagen 3 via Google Gemini REST API.
 * @param {string} prompt - The descriptive prompt for the image.
 * @param {string} aspectRatio - "16:9", "1:1", or "9:16".
 * @returns {Promise<string>} - Returns the local URL path to the downloaded image.
 */
export const generateReferenceImageAsync = async (prompt, aspectRatio = "16:9") => {
    const API_KEY = process.env.GEMINI_API_KEY;
    if (!API_KEY) {
        throw new Error("GEMINI_API_KEY is missing from environment variables.");
    }

    console.log(`[Imagen 3] Generating reference image. Aspect Ratio: ${aspectRatio}`);
    
    // Map standard aspect ratios to what Imagen 3 expects if necessary
    // Gemini API for Imagen typically accepts aspect_ratio as "16:9", "1:1", "3:4", "4:3", "9:16"
    
    try {
        const modelName = "imagen-4.0-generate-001";
        const response = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:predict`,
            {
                instances: [
                    { prompt: prompt }
                ],
                parameters: {
                    sampleCount: 1,
                    aspectRatio: aspectRatio
                }
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': API_KEY
                }
            }
        );

        if (response.data && response.data.predictions && response.data.predictions.length > 0) {
            const prediction = response.data.predictions[0];
            const base64Data = prediction.bytesBase64Encoded;
            
            if (!base64Data) {
                throw new Error("No image data returned from Imagen 3.");
            }

            // Save the base64 string to a file locally
            const buffer = Buffer.from(base64Data, 'base64');
            const publicDir = path.join(__dirname, '..', 'public');
            const outputDir = path.join(publicDir, 'outputs');
            
            fs.mkdirSync(outputDir, { recursive: true });
            
            const filename = `imagen-ref-${Date.now()}-${Math.floor(Math.random() * 1000)}.jpg`;
            const localPath = path.join(outputDir, filename);
            
            fs.writeFileSync(localPath, buffer);
            console.log(`[Imagen 3] Image saved to: ${localPath}`);
            
            return `/outputs/${filename}`;
        } else {
            console.error("[Imagen 3] Unexpected response:", JSON.stringify(response.data));
            throw new Error("Failed to generate image: Invalid response structure.");
        }
    } catch (error) {
        const status = error.response?.status || null;
        console.error("[Imagen 3] Reference image generation failed:", { status, errorType: error.name });
        throw new Error(
            status
                ? `Reference image generation failed (provider status ${status}).`
                : 'Reference image generation failed. Please try again.'
        );
    }
};
