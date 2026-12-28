import { useCallback, useEffect, useMemo, useState } from "react";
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

  const loadConversations = useCallback(async () => {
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
      if (conversationResult.status === "rejected") throw conversationResult.reason;
      setConversations(conversationResult.value);
      if (contactsResult.status === "fulfilled") {
        setAssignedContacts(contactsResult.value);
      } else {
        setError("Could not load assigned contacts. Your conversations are still available.");
      }
      return conversationResult.value;
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load your inbox.");
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [user?.role]);

  useEffect(() => { void loadConversations(); }, [loadConversations]);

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
    const timer = window.setTimeout(async () => {
      try {
        setIsSearching(true);
        setSearchError("");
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
  }, [query]);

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
    try {
      setBusyAction(true);
      await respondToMessageRequest(selectedConversation.id, action);
      if (action === "ACCEPT") setSection(selectedConversation.category);
      setSelectedId(null);
      await loadConversations();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update request.");
    } finally {
      setBusyAction(false);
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

      <section className="inbox-shell" aria-label="Messages inbox">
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
            />
            {query.trim().length >= 2 && (
              <div className="inbox-search-results" aria-label="People">
                {isSearching ? <p>Searching…</p> : searchError ? <p role="alert">{searchError}</p> : people.length ? people.map((person) => (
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
            {(Object.keys(sectionLabels) as Section[]).map((key) => {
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
                  className={section === key ? "inbox-sections__item is-active" : "inbox-sections__item"}
                  onClick={() => { setSection(key); setSelectedPerson(null); setSelectedId(null); }}
                >
                  <span>{sectionLabels[key]}</span>
                  <span className="inbox-sections__count">{count}</span>
                </button>
              );
            })}
          </nav>

          <div className="inbox-list-heading">
            <h2>{sectionLabels[section]}</h2>
            <span>{sectionConversations.length + unmessagedContacts.length}</span>
          </div>
          <div className="inbox-conversation-list">
            {isLoading ? <p className="inbox-list-state">Loading conversations…</p> : sectionConversations.length + unmessagedContacts.length === 0 ? (
              <p className="inbox-list-state">
                {section === "REQUESTS" ? "No message requests." : "No conversations here yet."}
              </p>
            ) : sectionConversations.map((conversation) => {
              const other = conversation.participants.find((participant) => participant.id !== user?.id);
              if (!other) return null;
              const isSelected = selectedId === conversation.id && !selectedPerson;
              return (
                <button
                  type="button"
                  key={conversation.id}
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
                <span className="inbox-avatar">{initials(selectedPerson.name)}</span>
                <div><h2>{selectedPerson.name}</h2><p>{selectedPerson.role === "TRAINER" ? "Trainer" : "Member"}</p></div>
              </header>
              <TrainerUserMessagingExample
                otherUserId={selectedPerson.id}
                otherUserName={selectedPerson.name}
                onConversationStarted={(conversationId) => {
                  void loadConversations().then((items) => {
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
                key={selectedConversation.id}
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
