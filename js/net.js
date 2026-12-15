const CDN = "https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm";

export async function connectRoom({ code, presence, onEvent }) {
  const { joinRoom } = await import(CDN);
  const room = joinRoom(
    {
      appId: "makimaki510151/zerudora",
      maxUsers: 4,
      identity: "none",
      relayConfig: { warnOnRelayFailure: false, redundancy: 4 },
    },
    code,
  );
  const self = await room.getSelf();
  const who = room.makeUserState("who");
  const mail = room.makeAction("mail");
  mail.onMessage((data, ctx) => onEvent({ type: "mail", data, userId: ctx.userId }));
  who.onChange(() => onEvent({ type: "presence" }));
  room.onUserJoin(({ userId }) => onEvent({ type: "join", userId }));
  room.onUserLeave(({ userId }) => onEvent({ type: "leave", userId }));
  room.onError((error) => onEvent({ type: "error", error }));
  await who.set(presence);
  return {
    room,
    selfId: self.userId,
    getAll: () => who.getAll(),
    setPresence: (next) => who.set(next),
    send: (data) => mail.send(data).catch(() => {}),
    leave: () => room.leave(),
  };
}
