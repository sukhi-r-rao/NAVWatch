"use client";

import { MessageSquare, SquarePen, Trash2 } from "lucide-react";
import { deleteChat, newChat, selectChat, type Chat } from "@/lib/ask";

const DAY = 86_400_000;

function groups(chats: Chat[]) {
  const today = new Date().setHours(0, 0, 0, 0);
  const buckets: [string, Chat[]][] = [
    ["Today", chats.filter((c) => c.updatedAt >= today)],
    ["Previous 7 days", chats.filter((c) => c.updatedAt < today && c.updatedAt >= today - 7 * DAY)],
    ["Older", chats.filter((c) => c.updatedAt < today - 7 * DAY)],
  ];
  return buckets.filter(([, list]) => list.length);
}

/** "New chat" and the saved chats, newest first. `onPick` closes the drawer on small screens. */
export function ChatHistory({ chats, activeId, onPick }: { chats: Chat[]; activeId: string | null; onPick?: () => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-3">
      <button
        type="button"
        onClick={() => {
          newChat();
          onPick?.();
        }}
        className="flex h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border border-rule bg-paper px-3 text-small font-semibold transition-colors hover:border-stamp"
      >
        <SquarePen size={18} strokeWidth={1.75} aria-hidden />
        New chat
      </button>

      <nav aria-label="Chat history" className="min-h-0 flex-1 overflow-y-auto">
        {chats.length === 0 && <p className="px-2 py-3 text-caption text-ink-soft">Your chats will be listed here. They stay in this browser.</p>}
        {groups(chats).map(([label, list]) => (
          <div key={label} className="mb-4">
            <p className="px-2 pb-1.5 text-label text-ink-soft">{label}</p>
            <ul className="flex flex-col gap-0.5">
              {list.map((c) => (
                <li key={c.id} className={`group flex items-center rounded-lg ${c.id === activeId ? "bg-surface" : "hover:bg-surface/60"}`}>
                  <button
                    type="button"
                    onClick={() => {
                      selectChat(c.id);
                      onPick?.();
                    }}
                    aria-current={c.id === activeId ? "true" : undefined}
                    className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 text-left text-small"
                  >
                    <MessageSquare size={14} strokeWidth={1.5} aria-hidden className="shrink-0 text-ink-soft" />
                    <span className="truncate">{c.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteChat(c.id)}
                    aria-label={`Delete chat: ${c.title}`}
                    className="mr-1 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-ink-soft hover:text-loss focus-visible:opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                  >
                    <Trash2 size={14} strokeWidth={1.5} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}
