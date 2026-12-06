const { evaluate } = require("../services/achievementEngine");

// Re-evaluates achievements after any student mutation and merges the unlocks
// into the response body, so a toast fires at the moment the student earns
// something rather than the next time they open the achievements page.
//
// This wraps res.json rather than editing every route's response, which is a
// little indirect but means a new student endpoint cannot silently forget to
// report unlocks. It mirrors the client's response interceptor: one place on
// each side of the wire.
//
// IMPORTANT: this is mounted on the router, which means it runs BEFORE that
// router's own protect() middleware -- req.user does not exist yet here. Every
// decision that depends on the user therefore has to be made inside the
// res.json wrapper, which runs after the route handler, by which time protect()
// has populated req.user.
//
// Costs roughly five extra queries per mutating student request. If care
// actions ever feel slow, narrow this to the routers that can actually move a
// metric rather than evaluating on every write.
const attachAchievements = (req, res, next) => {
    // Reads never change a metric, and this is the one check that is safe to
    // make up front.
    if (req.method === "GET") return next();

    const sendJson = res.json.bind(res);

    res.json = (body) => {
        const isPlainObject =
            body && typeof body === "object" && !Array.isArray(body);

        const shouldEvaluate =
            req.user?.role === "student" &&
            res.statusCode < 400 &&
            isPlainObject;

        // Teachers, failed actions and non-object payloads pass straight
        // through: a rejected request should not trigger an evaluation.
        if (!shouldEvaluate) return sendJson(body);

        evaluate(req.user._id)
            .then(({ unlocked, firstEvaluation }) =>
                sendJson(
                    unlocked.length
                        ? {
                              ...body,
                              achievementsUnlocked: unlocked,
                              // Lets the client tell a backfill for a student
                              // who predates the feature from a genuine bulk
                              // unlock during play.
                              achievementsFirstRun: firstEvaluation,
                          }
                        : body
                )
            )
            // An achievement failure must never break the action the student
            // actually asked for.
            .catch((err) => {
                console.error("[achievements] evaluation failed:", err.message);
                sendJson(body);
            });

        return res;
    };

    next();
};

module.exports = attachAchievements;
