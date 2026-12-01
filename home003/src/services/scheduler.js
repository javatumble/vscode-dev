function hash(value) {
  let result = 2166136261;
  for (const character of String(value)) {
    result ^= character.charCodeAt(0);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function canDo(member, chore, weekDay) {
  const available =
    !member.availableDays?.length || member.availableDays.includes(weekDay);
  const preferred =
    !chore.preferredDays?.length || chore.preferredDays.includes(weekDay);
  const oldEnough = Number(member.age) >= Number(chore.minAge || 0);
  const allowed =
    !chore.eligibleMemberIds?.length ||
    chore.eligibleMemberIds.includes(member.id);
  return available && preferred && oldEnough && allowed;
}

function generateRotation({
  members = [],
  chores = [],
  history = [],
  seed = "default",
  weekDays = [],
}) {
  if (!members.length || !chores.length) return [];

  const loads = new Map(
    members.map((member) => [member.id, Number(member.currentPoints || 0)]),
  );
  const latest = new Map();
  for (const item of [...history].sort((a, b) =>
    String(b.weekStart).localeCompare(String(a.weekStart)),
  )) {
    const key = `${item.memberId}:${item.choreId}`;
    if (!latest.has(key)) latest.set(key, item.weekStart);
  }

  const orderedChores = [...chores].sort(
    (a, b) =>
      Number(b.points) - Number(a.points) ||
      hash(`${seed}:chore:${a.id}`) - hash(`${seed}:chore:${b.id}`),
  );

  return orderedChores.flatMap((chore) => {
    const day =
      chore.preferredDays?.find((candidate) => weekDays.includes(candidate)) ||
      weekDays[0];
    const eligible = members.filter((member) => canDo(member, chore, day));
    if (!eligible.length) return [];

    eligible.sort((a, b) => {
      const repeatedA = latest.has(`${a.id}:${chore.id}`) ? 1 : 0;
      const repeatedB = latest.has(`${b.id}:${chore.id}`) ? 1 : 0;
      return (
        loads.get(a.id) - loads.get(b.id) ||
        repeatedA - repeatedB ||
        hash(`${seed}:${chore.id}:${a.id}`) -
          hash(`${seed}:${chore.id}:${b.id}`)
      );
    });

    const member = eligible[0];
    loads.set(member.id, loads.get(member.id) + Number(chore.points));
    return [
      {
        choreId: chore.id,
        memberId: member.id,
        day,
        points: Number(chore.points),
      },
    ];
  });
}

module.exports = { generateRotation };
