import { randomUUID } from "crypto";
import { calendar_v3, google } from "googleapis";
import { env } from "../config/env";

interface CreateCalendarEventInput {
  trainer: { name: string; email: string };
  client: { name: string; email: string };
  startsAt: Date;
  endsAt: Date;
  timeZone: string;
}

const serviceError = (message: string, statusCode: number) =>
  Object.assign(new Error(message), { statusCode });

const createCalendarClient = () => {
  const {
    GOOGLE_CALENDAR_CLIENT_ID,
    GOOGLE_CALENDAR_CLIENT_SECRET,
    GOOGLE_CALENDAR_REFRESH_TOKEN,
  } = env;
  if (
    !GOOGLE_CALENDAR_CLIENT_ID ||
    !GOOGLE_CALENDAR_CLIENT_SECRET ||
    !GOOGLE_CALENDAR_REFRESH_TOKEN
  ) {
    throw serviceError(
      "Google Calendar is not configured. See the backend setup guide.",
      503
    );
  }

  const auth = new google.auth.OAuth2(
    GOOGLE_CALENDAR_CLIENT_ID,
    GOOGLE_CALENDAR_CLIENT_SECRET
  );
  auth.setCredentials({ refresh_token: GOOGLE_CALENDAR_REFRESH_TOKEN });
  return google.calendar({ version: "v3", auth });
};

const getMeetUrl = (event: calendar_v3.Schema$Event) =>
  event.hangoutLink ??
  event.conferenceData?.entryPoints?.find(
    (entryPoint) => entryPoint.entryPointType === "video"
  )?.uri;

const wait = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const deleteEvent = async (
  calendar: calendar_v3.Calendar,
  eventId: string
) => {
  try {
    await calendar.events.delete({
      calendarId: env.GOOGLE_CALENDAR_ID,
      eventId,
    });
  } catch (error) {
    console.error("Failed to remove incomplete Google Calendar event:", error);
  }
};

export const googleCalendarService = {
  async createCallEvent(input: CreateCalendarEventInput) {
    const calendar = createCalendarClient();
    let eventId: string | undefined;

    try {
      const response = await calendar.events.insert({
        calendarId: env.GOOGLE_CALENDAR_ID,
        conferenceDataVersion: 1,
        sendUpdates: "all",
        requestBody: {
          summary: `Fitness coaching call: ${input.trainer.name} and ${input.client.name}`,
          start: {
            dateTime: input.startsAt.toISOString(),
            timeZone: input.timeZone,
          },
          end: {
            dateTime: input.endsAt.toISOString(),
            timeZone: input.timeZone,
          },
          attendees: [input.trainer, input.client].filter((person, index) =>
            index === 0 || person.email !== input.trainer.email
          ).map((person) => ({
            email: person.email,
            displayName: person.name,
          })),
          conferenceData: {
            createRequest: {
              requestId: randomUUID(),
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
        },
      });

      eventId = response.data.id ?? undefined;
      if (!eventId) {
        throw serviceError("Google Calendar did not return an event ID.", 502);
      }

      let event = response.data;
      for (let attempt = 0; attempt < 5 && !getMeetUrl(event); attempt += 1) {
        await wait(1000);
        const refreshed = await calendar.events.get({
          calendarId: env.GOOGLE_CALENDAR_ID,
          eventId,
        });
        event = refreshed.data;
      }

      const meetUrl = getMeetUrl(event);
      if (!meetUrl || new URL(meetUrl).hostname !== "meet.google.com") {
        throw serviceError(
          "Google Calendar created the event but did not return a Google Meet link.",
          502
        );
      }

      return { eventId, meetUrl };
    } catch (error) {
      if (eventId) await deleteEvent(calendar, eventId);
      if (error instanceof Error && "statusCode" in error) throw error;

      console.error("Google Calendar event creation failed:", error);
      throw serviceError(
        "Google Calendar could not schedule the call. Check its configuration and try again.",
        502
      );
    }
  },

  async deleteCallEvent(eventId: string) {
    const calendar = createCalendarClient();
    await calendar.events.delete({
      calendarId: env.GOOGLE_CALENDAR_ID,
      eventId,
    });
  },
};
