import { randomBytes } from "crypto";
import { createServer } from "http";
import path from "path";
import dotenv from "dotenv";
import { google } from "googleapis";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
const redirectUri = "http://127.0.0.1:3011/";
const port = 3011;
const state = randomBytes(24).toString("hex");

if (!clientId || !clientSecret) {
  throw new Error(
    "Set GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET in the repo root .env first."
  );
}

const oauthClient = new google.auth.OAuth2(
  clientId,
  clientSecret,
  redirectUri
);

const server = createServer(async (request, response) => {
  const callbackUrl = new URL(request.url ?? "/", redirectUri);
  if (callbackUrl.searchParams.get("state") !== state) {
    response.writeHead(400).end("OAuth state did not match. You can close this tab.");
    return;
  }

  const oauthError = callbackUrl.searchParams.get("error");
  if (oauthError) {
    response.writeHead(400).end("Google authorization was not completed.");
    console.error(`Google authorization failed: ${oauthError}`);
    server.close();
    return;
  }

  const code = callbackUrl.searchParams.get("code");
  if (!code) {
    response.writeHead(400).end("Google did not return an authorization code.");
    server.close();
    return;
  }

  try {
    const { tokens } = await oauthClient.getToken(code);
    if (!tokens.refresh_token) {
      throw new Error(
        "Google did not return a refresh token. Revoke the app's access and try again."
      );
    }

    response
      .writeHead(200, { "Content-Type": "text/plain; charset=utf-8" })
      .end("Google Calendar is connected. You can close this tab.");
    console.log("\nAdd this value to the repo root .env and your deployment secrets:");
    console.log(`GOOGLE_CALENDAR_REFRESH_TOKEN=${tokens.refresh_token}`);
    server.close();
  } catch (error) {
    response.writeHead(500).end("Could not finish Google authorization.");
    console.error("Could not exchange the Google authorization code:", error);
    server.close();
    process.exitCode = 1;
  }
});

server.listen(port, "127.0.0.1", () => {
  const authorizationUrl = oauthClient.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/calendar.events"],
    state,
  });
  console.log(`Open this URL and authorize the shared calendar account:\n${authorizationUrl}`);
  console.log(`Waiting for Google's callback at ${redirectUri}`);
});
