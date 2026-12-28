import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import MessagingComponent from "../../components/MessagingComponent";
import { TrainerUserMessagingExample } from "../MessagingPageExample";
import { fetchMyTrainer } from "../../services/user.service";
import { fetchMyClients } from "../../services/trainer.service";
import {
  fetchConversations,
  respondToMessageRequest,
  searchMessagePeople,
  type ConversationCategory,
  type ConversationSummary,
  type MessagePerson,
} from "../../services/chat.service";
import "./Inbox.css";

type Section = ConversationCategory | "REQUESTS";

const sectionLabels: Record<Section, string> = {
  MY_TRAINER: "My trainer",
  MY_CLIENTS: "My clients",
  OTHERS: "Others",
  REQUESTS: "Requests",
};

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

const previewFor = (conversation: ConversationSummary, userId: string) => {
  const lastMessage = conversation.messages[0];
  if (!lastMessage) return conversation.status === "PENDING" ? "Message request" : "Start a conversation";
  const prefix = lastMessage.sender.id === userId ? "You: " : "";
  return `${prefix}${lastMessage.content}`;
};

const Inbox = () => {
  const { user } = useAuth();
  const defaultSection: Section = user?.role === "TRAINER" ? "MY_CLIENTS" : "MY_TRAINER";
  const [section, setSection] = useState<Section>(defaultSection);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [assignedContacts, setAssignedContacts] = useState<MessagePerson[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<MessagePerson | null>(null);
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<MessagePerson[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState("");
  const requestVersion = useRef(0);
  const activeProfile = useRef(user?.id);
  const selectedPersonRef = useRef(selectedPerson);
  const visibleSections: Section[] = [defaultSection, "OTHERS", "REQUESTS"];

  useEffect(() => { activeProfile.current = user?.id; }, [user?.id]);
  useEffect(() => { selectedPersonRef.current = selectedPerson; }, [selectedPerson]);

  const loadConversations = useCallback(async () => {
    if (!user?.id) return null;
    const version = ++requestVersion.current;
    try {
      setError("");
      const [conversationResult, contactsResult] = await Promise.allSettled([
        fetchConversations(),
        user?.role === "TRAINER"
          ? fetchMyClients().then((clients) => clients.map((client): MessagePerson => ({
              id: client.user.id, name: client.user.name, role: "USER",
            })))
          : fetchMyTrainer().then((link): MessagePerson[] => link ? [{
              id: link.trainer.user.id, name: link.trainer.user.name, role: "TRAINER",
            }] : []),
      ]);
      if (version !== requestVersion.current) return null;
      if (conversationResult.status === "rejected") throw conversationResult.reason;
      setConversations(conversationResult.value);
      if (contactsResult.status === "fulfilled") {
        setAssignedContacts(contactsResult.value);
      } else {
        setError("Could not load assigned contacts. Your conversations are still available.");
      }
      return conversationResult.value;
    } catch (loadError) {
      if (version === requestVersion.current) {
        setError(loadError instanceof Error ? loadError.message : "Could not load your inbox.");
      }
      return null;
    } finally {
      if (version === requestVersion.current) setIsLoading(false);
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    setSection(user?.role === "TRAINER" ? "MY_CLIENTS" : "MY_TRAINER");
    setSelectedId(null);
    setSelectedPerson(null);
    setQuery("");
    setPeople([]);
    setSearchError("");
    setIsSearching(false);
    setBusyAction(false);
    setConversations([]);
    setAssignedContacts([]);
    setIsLoading(true);
    void loadConversations();
    // Invalidate every outstanding inbox load when the active profile changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { requestVersion.current++; };
  }, [loadConversations, user?.role]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void loadConversations();
    };
    const timer = window.setInterval(refreshWhenVisible, 20_000);
    window.addEventListener("focus", refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [loadConversations]);

  useEffect(() => {
    const search = query.trim();
    if (search.length < 2) {
      setPeople([]);
      setIsSearching(false);
      setSearchError("");
      return;
    }
    let active = true;
    setIsSearching(true);
    setPeople([]);
    setSearchError("");
    const timer = window.setTimeout(async () => {
      try {
        const result = await searchMessagePeople(search);
        if (active) setPeople(result);
      } catch {
        if (active) {
          setPeople([]);
          setSearchError("Could not search people. Please try again.");
        }
      } finally {
        if (active) setIsSearching(false);
      }
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, user?.id]);

  const requestConversations = useMemo(
    () => conversations.filter((conversation) => conversation.status === "PENDING"),
    [conversations]
  );
  const sectionConversations = useMemo(() => (section === "REQUESTS"
    ? requestConversations
    : conversations.filter((conversation) => conversation.status === "ACCEPTED" && conversation.category === section))
    .slice().sort((a, b) => new Date(b.messages[0]?.createdAt ?? b.createdAt).getTime() - new Date(a.messages[0]?.createdAt ?? a.createdAt).getTime()),
  [conversations, requestConversations, section]);
  const unmessagedContacts = useMemo(() => {
    if (section !== (user?.role === "TRAINER" ? "MY_CLIENTS" : "MY_TRAINER")) return [];
    return assignedContacts.filter((contact) => !conversations.some((conversation) =>
      conversation.participants.some((participant) => participant.id === contact.id)
    ));
  }, [assignedContacts, conversations, section, user?.role]);
  const selectedConversation = conversations.find((conversation) => conversation.id === selectedId) ?? null;
  const selectedOther = selectedConversation?.participants.find((participant) => participant.id !== user?.id);
  const incomingRequest = selectedConversation?.status === "PENDING" && selectedConversation.requestDirection === "INCOMING";

  const selectPerson = (person: MessagePerson) => {
    const existing = conversations.find((conversation) =>
      conversation.participants.some((participant) => participant.id === person.id)
    );
    if (existing) {
      setSelectedPerson(null);
      setSelectedId(existing.id);
      setSection(existing.status === "PENDING" ? "REQUESTS" : existing.category);
    } else {
      setSelectedPerson(person);
      setSelectedId(null);
      setSection(assignedContacts.some((contact) => contact.id === person.id)
        ? user?.role === "TRAINER" ? "MY_CLIENTS" : "MY_TRAINER"
        : "OTHERS");
    }
    setQuery("");
    setPeople([]);
  };

  const respond = async (action: "ACCEPT" | "DELETE") => {
    if (!selectedConversation) return;
    const profileId = user?.id;
    try {
      setBusyAction(true);
      await respondToMessageRequest(selectedConversation.id, action);
      if (activeProfile.current !== profileId) return;
      if (action === "ACCEPT") setSection(selectedConversation.category);
      if (action === "DELETE") setSelectedId(null);
      await loadConversations();
    } catch (requestError) {
      if (activeProfile.current === profileId) {
        setError(requestError instanceof Error ? requestError.message : "Could not update request.");
      }
    } finally {
      if (activeProfile.current === profileId) setBusyAction(false);
    }
  };

  return (
    <main className="inbox-page">
      <header className="inbox-page__heading">
        <div>
          <p className="inbox-page__eyebrow">Your conversations</p>
          <h1>Inbox</h1>
          <p>Keep up with your coaching circle and message the community.</p>
        </div>
        <button className="inbox-page__refresh" type="button" onClick={() => void loadConversations()}>
          Refresh
        </button>
      </header>

      {error && <p className="inbox-page__error" role="alert">{error}</p>}

      <section className={`inbox-shell${selectedPerson || selectedConversation ? " inbox-shell--conversation-open" : ""}`} aria-label="Messages inbox">
        <aside className="inbox-sidebar">
          <div className="inbox-sidebar__search-wrap">
            <label className="inbox-sidebar__search-label" htmlFor="inbox-people-search">Find people</label>
            <input
              id="inbox-people-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name"
              autoComplete="off"
              aria-controls="inbox-search-results"
              aria-expanded={query.trim().length >= 2}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setQuery("");
                  setPeople([]);
                }
              }}
            />
            {query.trim().length >= 2 && (
              <div id="inbox-search-results" className="inbox-search-results" aria-label="People" aria-live="polite">
                {isSearching ? <p role="status">Searching…</p> : searchError ? <p role="alert">{searchError}</p> : people.length ? people.map((person) => (
                  <button type="button" key={person.id} onClick={() => selectPerson(person)}>
                    <span className="inbox-avatar">{initials(person.name)}</span>
                    <span><strong>{person.name}</strong><small>{person.role === "TRAINER" ? "Trainer" : "Member"}</small></span>
                    <span className="inbox-search-results__action">Message</span>
                  </button>
                )) : <p>No people found.</p>}
              </div>
            )}
          </div>

          <nav className="inbox-sections" aria-label="Inbox sections">
            {visibleSections.map((key) => {
              const count = key === "REQUESTS"
                ? requestConversations.filter((conversation) => conversation.requestDirection === "INCOMING").length
                : conversations.filter((conversation) => conversation.status === "ACCEPTED" && conversation.category === key).length +
                  (key === (user?.role === "TRAINER" ? "MY_CLIENTS" : "MY_TRAINER")
                    ? assignedContacts.filter((contact) => !conversations.some((conversation) =>
                        conversation.participants.some((participant) => participant.id === contact.id)
                      )).length : 0);
              return (
                <button
                  key={key}
                  type="button"
                  aria-current={section === key ? "page" : undefined}
                  className={section === key ? "inbox-sections__item is-active" : "inbox-sections__item"}
                  onClick={() => { setSection(key); setSelectedPerson(null); setSelectedId(null); }}
                >
                  <span>{sectionLabels[key]}</span>
                  <span className="inbox-sections__count" aria-label={key === "REQUESTS" ? `${count} incoming requests` : `${count} conversations`}>{count}</span>
                </button>
              );
            })}
          </nav>

          <div className="inbox-list-heading">
            <h2>{sectionLabels[section]}</h2>
            <span>{sectionConversations.length + unmessagedContacts.length}</span>
          </div>
          <div className="inbox-conversation-list">
            {isLoading ? <p className="inbox-list-state" role="status">Loading conversations…</p> : sectionConversations.length + unmessagedContacts.length === 0 ? (
              <p className="inbox-list-state">
                {section === "REQUESTS" ? "No message requests yet." : section === "MY_TRAINER" ? "Your trainer will appear here when assigned." : section === "MY_CLIENTS" ? "Your clients will appear here when assigned." : "No other conversations yet. Search for someone to start one."}
              </p>
            ) : sectionConversations.map((conversation) => {
              const other = conversation.participants.find((participant) => participant.id !== user?.id);
              if (!other) return null;
              const isSelected = selectedId === conversation.id && !selectedPerson;
              return (
                <button
                  type="button"
                  key={conversation.id}
                  aria-pressed={isSelected}
                  className={`inbox-conversation${isSelected ? " is-selected" : ""}`}
                  onClick={() => { setSelectedId(conversation.id); setSelectedPerson(null); }}
                >
                  <span className="inbox-avatar">{initials(other.name)}</span>
                  <span className="inbox-conversation__copy">
                    <span className="inbox-conversation__top"><strong>{other.name}</strong>{conversation.status === "PENDING" && <em>{conversation.requestDirection === "INCOMING" ? "New request" : "Sent"}</em>}</span>
                    <small>{previewFor(conversation, user?.id ?? "")}</small>
                  </span>
                </button>
              );
            })}
            {!isLoading && unmessagedContacts.map((contact) => (
              <button type="button" key={contact.id}
                className={`inbox-conversation${selectedPerson?.id === contact.id ? " is-selected" : ""}`}
                aria-pressed={selectedPerson?.id === contact.id}
                onClick={() => selectPerson(contact)}>
                <span className="inbox-avatar">{initials(contact.name)}</span>
                <span className="inbox-conversation__copy">
                  <span className="inbox-conversation__top"><strong>{contact.name}</strong></span>
                  <small>Start a conversation</small>
                </span>
              </button>
            ))}
          </div>
        </aside>

        <section className="inbox-thread" aria-label="Conversation">
          {selectedPerson ? (
            <>
              <header className="inbox-thread__header">
                <button type="button" className="inbox-thread__back" onClick={() => setSelectedPerson(null)} aria-label="Back to conversations">←</button>
                <span className="inbox-avatar">{initials(selectedPerson.name)}</span>
                <div><h2>{selectedPerson.name}</h2><p>{selectedPerson.role === "TRAINER" ? "Trainer" : "Member"}</p></div>
              </header>
              <TrainerUserMessagingExample
                otherUserId={selectedPerson.id}
                otherUserName={selectedPerson.name}
                onConversationStarted={(conversationId) => {
                  const personId = selectedPerson.id;
                  const profileId = user?.id;
                  void loadConversations().then((items) => {
                    if (activeProfile.current !== profileId || selectedPersonRef.current?.id !== personId) return;
                    const opened = items?.find((item) => item.id === conversationId);
                    if (!opened) return;
                    setSelectedPerson(null);
                    setSelectedId(conversationId);
                    setSection(opened.status === "PENDING" ? "REQUESTS" : opened.category);
                  });
                }}
              />
            </>
          ) : selectedConversation && selectedOther ? (
            <>
              <header className="inbox-thread__header">
                <button type="button" className="inbox-thread__back" onClick={() => setSelectedId(null)} aria-label="Back to conversations">←</button>
                <span className="inbox-avatar">{initials(selectedOther.name)}</span>
                <div><h2>{selectedOther.name}</h2><p>{selectedOther.role === "TRAINER" ? "Trainer" : "Member"}</p></div>
                {incomingRequest && <span className="inbox-thread__request-label">Message request</span>}
              </header>
              {incomingRequest && (
                <div className="inbox-request-actions">
                  <span>Accept to reply and move this conversation into your inbox.</span>
                  <div>
                    <button type="button" onClick={() => void respond("DELETE")} disabled={busyAction}>Delete</button>
                    <button type="button" className="is-accept" onClick={() => void respond("ACCEPT")} disabled={busyAction}>{busyAction ? "Saving…" : "Accept"}</button>
                  </div>
                </div>
              )}
              <MessagingComponent
                key={`${selectedConversation.id}:${selectedConversation.status}`}
                conversationId={selectedConversation.id}
                otherUserId={selectedOther.id}
                otherUserName={selectedOther.name}
                showHeader={false}
                conversationStatus={selectedConversation.status}
                requestedById={selectedConversation.requestedById}
              />
            </>
          ) : (
            <div className="inbox-empty-state">
              <div className="inbox-empty-state__symbol" aria-hidden="true">✉</div>
              <h2>Your messages</h2>
              <p>Choose a conversation or search for someone to send a message.</p>
            </div>
          )}
        </section>
      </section>
    </main>
  );
};

export default Inbox;
