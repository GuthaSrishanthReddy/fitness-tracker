import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TrainerUserMessagingExample } from "../../pages/MessagingPageExample";
import ScheduleCallPanel from "./ScheduleCallPanel";
import "./ChatLauncher.css";

interface ChatLauncherProps {
  otherUserId: string;
  otherUserName: string;
  buttonLabel: string;
  canSchedule?: boolean;
}

const ChatLauncher = ({
  otherUserId,
  otherUserName,
  buttonLabel,
  canSchedule = true,
}: ChatLauncherProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"chat" | "schedule">("chat");
  const titleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const launcherButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const launcherButton = launcherButtonRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        return;
      }

      if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable?.length) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      launcherButton?.focus();
    };
  }, [isOpen]);

  return (
    <>
      <button
        ref={launcherButtonRef}
        className="chat-launcher__button"
        type="button"
        onClick={() => setIsOpen(true)}
      >
        <span aria-hidden="true">✉</span>
        {buttonLabel}
      </button>

      {isOpen &&
        createPortal(
          <div
            className="chat-launcher__overlay"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) setIsOpen(false);
            }}
          >
            <section
              ref={dialogRef}
              className="chat-launcher__dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
            >
              <header className="chat-launcher__header">
                <div>
                  <p className="chat-launcher__eyebrow">Direct message</p>
                  <h2 id={titleId}>{otherUserName}</h2>
                </div>
                <div className="chat-launcher__header-controls">
                  <div className="chat-launcher__tabs" role="tablist" aria-label="Communication options">
                    <button
                      id={`${titleId}-chat-tab`}
                      className="chat-launcher__tab"
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "chat"}
                      aria-controls={`${titleId}-panel`}
                      onClick={() => setActiveTab("chat")}
                    >
                      Chat
                    </button>
                    {canSchedule && <button
                      id={`${titleId}-schedule-tab`}
                      className="chat-launcher__tab"
                      type="button"
                      role="tab"
                      aria-selected={activeTab === "schedule"}
                      aria-controls={`${titleId}-panel`}
                      onClick={() => setActiveTab("schedule")}
                    >
                      Schedule call
                    </button>}
                  </div>
                  <button
                    ref={closeButtonRef}
                    className="chat-launcher__close"
                    type="button"
                    aria-label="Close chat"
                    onClick={() => setIsOpen(false)}
                  >
                    ×
                  </button>
                </div>
              </header>
              <div
                className="chat-launcher__content"
                id={`${titleId}-panel`}
                role="tabpanel"
                aria-labelledby={`${titleId}-${activeTab}-tab`}
              >
                {activeTab === "chat" ? (
                  <TrainerUserMessagingExample
                    otherUserId={otherUserId}
                    otherUserName={otherUserName}
                  />
                ) : (
                  <ScheduleCallPanel
                    otherUserId={otherUserId}
                    otherUserName={otherUserName}
                  />
                )}
              </div>
            </section>
          </div>,
          document.body
        )}
    </>
  );
};

export default ChatLauncher;
