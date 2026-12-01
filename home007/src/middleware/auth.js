function requireAuth(request, response, next) {
  if (!request.session.userId) return response.redirect("/login");
  next();
}

function authorizedGarden(database, userId, gardenId) {
  return database
    .prepare(
      `
    SELECT g.* FROM gardens g
    JOIN household_members hm ON hm.household_id = g.household_id
    WHERE g.id = ? AND hm.user_id = ?
  `,
    )
    .get(gardenId, userId);
}

module.exports = { authorizedGarden, requireAuth };
