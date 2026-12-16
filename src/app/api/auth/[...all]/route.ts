import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

export const maxDuration = 15;

export const { GET, POST } = toNextJsHandler(auth);
