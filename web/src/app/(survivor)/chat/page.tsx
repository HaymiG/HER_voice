"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageProvider";
import { isTimeout, sendMessage, type MessageResponse } from "@/api/client";
import { getSessionId, setSessionId } from "@/lib/session";
import { getSettings } from "@/lib/settings";
import LanguageSwitch from "@/components/LanguageSwitch";
import ReplyCard from "@/components/chat/ReplyCard";
import Composer from "@/components/chat/Composer";
import { BotAvatar, UserAvatar } from "@/components/chat/Avatar";

type ChatItem =
  | { id: string; at: number; kind: "user"; text: string }
  | { id: string; at: number; kind: "reply"; response: MessageResponse }
  | { id: string; at: number; kind: "error"; slow: boolean };

// Chat (PDR 6.1), laid out like a messaging app: the assistant on the left, her on the right.
// Messages and their times live in memory only: nothing is written to browser storage,
// so closing the tab or using Quick exit leaves no trace on the phone.
export default function ChatPage() {
  const { t, lang } = useLanguage();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [openedAt, setOpenedAt] = useState<number | null>(null);
  const nextId = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOpenedAt(Date.now()), []);

  useEffect(() => {
    if (items.length > 0) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [items, waiting]);

  const newId = () => `m${nextId.current++}`;
  const clock = (at: number | null) =>
    at === null ? "" : new Intl.DateTimeFormat(lang === "am" ? "am-ET" : "en-GB", { hour: "numeric", minute: "2-digit" }).format(at);

  async function handleSend(text: string) {
    setItems((prev) => [...prev, { id: newId(), at: Date.now(), kind: "user", text }]);
    setWaiting(true);
    try {
      const response = await sendMessage(getSessionId(), text, lang, getSettings().retentionHours);
      setSessionId(response.session_id);
      setItems((prev) => [...prev, { id: newId(), at: Date.now(), kind: "reply", response }]);
    } catch (e) {
      // "slow" means the server did not answer in time: she is told so, and pointed to the numbers at the top.
      setItems((prev) => [...prev, { id: newId(), at: Date.now(), kind: "error", slow: isTimeout(e) }]);
    } finally {
      setWaiting(false);
    }
  }

  const lastReplyId = [...items].reverse().find((i) => i.kind === "reply")?.id;

  return (
    <div className="flex min-h-[calc(100dvh-3rem)] flex-col bg-surface">
      {/* Chat header: who she is talking to, stated honestly */}
      <header className="sticky top-12 z-30 border-b border-line bg-surface-card/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-2xl items-center gap-3 px-3 sm:px-4">
          <Link
            href="/"
            aria-label={t("back")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-primary transition-colors hover:bg-primary-soft/60"
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
          <BotAvatar size="h-10 w-10" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-headline text-lg font-semibold leading-tight text-ink sm:text-xl">{t("chat_assistant")}</h1>
            <p className="text-[11px] leading-tight text-ink-soft sm:text-xs">{t("chat_status")}</p>
          </div>
          <LanguageSwitch />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-4 px-3 py-5 sm:px-4" aria-live="polite">
        <p className="self-center rounded-full bg-cream px-3 py-1 text-xs font-semibold text-ink-soft">
          {t("chat_today")} · {t("chat_title")}
        </p>

        {/* Welcome message from the assistant */}
        <div className="flex items-end gap-2.5">
          <BotAvatar />
          <div className="flex max-w-[82%] flex-col gap-1">
            <p className="rounded-2xl rounded-bl-md border border-line bg-surface-card px-4 py-3 text-pretty text-ink shadow-[0_6px_18px_-8px_rgba(48,35,31,0.18)]">
              {t("chat_welcome")}
            </p>
            <span className="pl-2 text-xs text-ink-soft tabular-nums">{clock(openedAt)}</span>
          </div>
        </div>

        {items.map((item) => {
          if (item.kind === "user") {
            return (
              <div key={item.id} className="message-in flex items-end justify-end gap-2.5">
                <div className="flex max-w-[78%] flex-col items-end gap-1">
                  <p className="whitespace-pre-line rounded-2xl rounded-br-md bg-primary px-4 py-3 text-pretty text-on-primary shadow-[0_8px_18px_-8px_rgba(34,34,38,0.28)]">
                    <span className="sr-only">{t("chat_you")}: </span>
                    {item.text}
                  </p>
                  <span className="pr-2 text-xs text-ink-soft tabular-nums">{clock(item.at)}</span>
                </div>
                <UserAvatar />
              </div>
            );
          }
          if (item.kind === "error") {
            return (
              <p key={item.id} role="alert" className="message-in rounded-2xl border border-primary bg-[#fbece6] p-4 text-ink">
                {t(item.slow ? "chat_slow" : "chat_error")}
              </p>
            );
          }
          return (
            <ReplyCard
              key={item.id}
              id={item.id}
              time={clock(item.at)}
              response={item.response}
              showOptions={item.id === lastReplyId && !waiting}
            />
          );
        })}

        {/* Three bouncing dots while a reply is being written */}
        {waiting && (
          <div className="message-in flex items-end gap-2.5">
            <BotAvatar />
            <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-line bg-surface-card px-4 py-4">
              <span className="sr-only">{t("chat_typing")}</span>
              <span aria-hidden="true" className="typing-dot h-2 w-2 rounded-full bg-primary" />
              <span aria-hidden="true" className="typing-dot h-2 w-2 rounded-full bg-primary" />
              <span aria-hidden="true" className="typing-dot h-2 w-2 rounded-full bg-primary" />
            </div>
          </div>
        )}
        <div ref={endRef} />
      </main>

      <Composer onSend={handleSend} disabled={waiting} />
    </div>
  );
}
