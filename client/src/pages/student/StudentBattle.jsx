import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import api from "../../api/api";
import "./StudentBattle.css";
import StatIcon from "../../components/StatIcon";
import { ACCESSORY_SLOTS, resolveAccessory, groundShift } from "../../utils/accessories";
import { BATTLE_TOKEN_IMAGE } from "../../utils/items";

export default function StudentBattle() {
    const [battleStatus, setBattleStatus] = useState(null);
    const [pet, setPet] = useState(null);
    const [equipment, setEquipment] = useState({});
    const [battleResult, setBattleResult] = useState(null);
    const [animatingRound, setAnimatingRound] = useState(null);
    const [displayedLog, setDisplayedLog] = useState([]);
    const [loading, setLoading] = useState(true);
    const [battling, setBattling] = useState(false);
    const [petAttacking, setPetAttacking] = useState(false);
    const [monsterAttacking, setMonsterAttacking] = useState(false);
    const [error, setError] = useState("");
    const logRef = useRef(null);
    const [revealPhase, setRevealPhase] = useState(null);   // null | "drop" | "shake" | "open"
    const revealTimers = useRef([]);
    const [petHurt, setPetHurt] = useState(false);
    const [monsterHurt, setMonsterHurt] = useState(false);
    const [hurtSrc, setHurtSrc] = useState({ pet: null, monster: null });

    const clearReveal = () => {
        revealTimers.current.forEach(clearTimeout);
        revealTimers.current = [];
        setRevealPhase(null);
        setPetAttacking(false);
        setMonsterAttacking(false);
        setPetHurt(false);
        setMonsterHurt(false);
    };

    // Just the fields that decide whether another fight is available.
    // Deliberately does NOT touch `monster`: after a win the defeated monster
    // and its chest stay on screen until the student presses again, so
    // swapping in the next one here would clear the reward before they had
    // seen what they got.
    const refreshAvailability = async () => {
        try {
            const { data } = await api.get("/api/battle/status");

            setBattleStatus((prev) =>
                prev
                    ? {
                          ...prev,
                          dailyBattleUsed: data.dailyBattleUsed,
                          tokensHeld: data.tokensHeld,
                          canBattle: data.canBattle,
                      }
                    : prev
            );
        } catch {
            // The button stays as the optimistic update left it.
        }
    };

    const fetchStatus = async () => {
        try {
            const [statusRes, petRes, equipRes] = await Promise.all([
                api.get("/api/battle/status"),
                api.get("/api/pets/my-pet"),
                api.get("/api/inventory/equipment"),
            ]);
            setBattleStatus(statusRes.data);
            setPet(petRes.data);
            setEquipment(equipRes.data || {});
        } catch (err) {
            setError("Failed to load battle.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => () => revealTimers.current.forEach(clearTimeout), []);

    useEffect(() => {
        fetchStatus();
    }, []);

    useEffect(() => {
        if (logRef.current) {
            logRef.current.scrollTop = logRef.current.scrollHeight;
        }
    }, [displayedLog]);

    useEffect(() => {
        if (!pet || !battleStatus?.monster) return;

        const load = (src) => new Promise((resolve) => {
            const img = new Image();
            img.onload  = () => resolve(src);
            img.onerror = () => resolve(null);
            img.src = src;
        });

        Promise.all([
            load(`/assets/pets/${pet.species}_hurt.png`),
            load(battleStatus.monster.imageKey.replace(".png", "_hurt.png")),
        ]).then(([petSrc, monsterSrc]) => setHurtSrc({ pet: petSrc, monster: monsterSrc }));
    }, [pet, battleStatus]);


    const handleAttack = async () => {
        setBattling(true);
        setError("");

        // Pressing the button is what moves on from the last fight, so the
        // next monster is loaded HERE rather than when the previous battle
        // ended -- that is what lets the defeated one and its chest stay on
        // screen in the meantime.
        //
        // The fetch comes BEFORE the victory view is cleared, and everything
        // is then applied together. Clearing first rendered the PREVIOUS
        // monster alive for a frame -- battleResult was gone but the new
        // status had not arrived yet -- which is the flash. React batches the
        // setters below into one render because nothing awaits between them.
        let fresh;

        try {
            const [statusRes, petRes, equipRes] = await Promise.all([
                api.get("/api/battle/status"),
                api.get("/api/pets/my-pet"),
                api.get("/api/inventory/equipment"),
            ]);

            fresh = statusRes.data;

            setBattleStatus(fresh);
            setPet(petRes.data);
            setEquipment(equipRes.data || {});
        } catch {
            setError("Failed to load battle.");
            setBattling(false);
            return;
        }

        setBattleResult(null);
        setDisplayedLog([]);
        setAnimatingRound(null);
        clearReveal();

        // The server spends the token as the request arrives, so the count
        // drops here rather than after the rounds have finished animating --
        // several seconds later, long after the student saw it spent.
        // Read from the status just fetched, not the closure's stale copy.
        const spendingToken = fresh?.dailyBattleUsed && (fresh?.tokensHeld ?? 0) > 0;

        if (spendingToken) {
            setBattleStatus((prev) => {
                if (!prev) return prev;

                const tokensHeld = Math.max(0, (prev.tokensHeld ?? 0) - 1);

                // canBattle has to move with the count, or spending the last
                // token leaves the button enabled and reading "Use a Token"
                // with nothing to spend.
                return {
                    ...prev,
                    tokensHeld,
                    canBattle: !prev.dailyBattleUsed || tokensHeld > 0,
                };
            });
        }

        try {
            const res = await api.post("/api/battle/attack");
            const data = res.data;
            const at = (ms, fn) => revealTimers.current.push(setTimeout(fn, ms));

            // Animate through rounds
            let i = 0;
            const stepRound = () => {
                if (i >= data.rounds.length) {
                    const endLines = [];

                    if (data.petWon) {
                        endLines.push("Victory! Monster defeated!");
                    } else {
                        const startHP = battleStatus.monster.currentHP ?? battleStatus.monster.maxHP;
                        const dealt   = Math.max(0, startHP - data.finalMonsterHP);
                        const pct     = Math.round((data.finalMonsterHP / battleStatus.monster.maxHP) * 100);

                        endLines.push(`${pet.name} dealt ${dealt} damage today!`);
                        endLines.push(`${battleStatus.monster.name} is down to ${pct}%! Come back tomorrow!`);
                    }
                    if (data.petWon && data.reward) {
                        endLines.push(`+${data.reward.xp} XP earned!`);
                        if (data.reward.leveledUp) endLines.push("Your pet leveled up!");
                    }
                    setDisplayedLog(prev => [...prev, ...endLines]);
                    setBattleResult(data);
                    setAnimatingRound(null);
                    setPetAttacking(false);
                    setMonsterAttacking(false);

                    // Unlocked here, not at the end of the chest animation.
                    // Hanging it off that chain meant anything that cut the
                    // chain short left the button disabled until a reload.
                    setBattling(false);
                    refreshAvailability();

                    if (data.petWon && data.reward) {
                        revealTimers.current.push(
                            setTimeout(() => setRevealPhase("drop"),  950),
                            setTimeout(() => setRevealPhase("shake"), 1700),
                            setTimeout(() => {
                                setRevealPhase("open");
                                setDisplayedLog(prev => [...prev, `Item dropped: ${data.reward.itemName}!`]);
                            }, 2450),
                        );
                    }
                    return;
                }
                const round = data.rounds[i];
                setAnimatingRound(round);
                setDisplayedLog(prev => [...prev, ...round.lines]);

                setPetAttacking(true);
                at(200, () => setMonsterHurt(true));      // contact
                at(450, () => setMonsterHurt(false));
                at(350, () => setPetAttacking(false));

                if (round.lines.length > 1) {
                    at(350, () => setMonsterAttacking(true));
                    at(550, () => setPetHurt(true));      // contact
                    at(800, () => setPetHurt(false));
                    at(700, () => setMonsterAttacking(false));
                }

                i++;
                at(900, stepRound);

            };
            stepRound();
        } catch (err) {
            // Nothing was spent if the request failed, so give the optimistic
            // decrement back.
            if (spendingToken) {
                setBattleStatus((prev) => {
                    if (!prev) return prev;

                    const tokensHeld = (prev.tokensHeld ?? 0) + 1;

                    return {
                        ...prev,
                        tokensHeld,
                        canBattle: !prev.dailyBattleUsed || tokensHeld > 0,
                    };
                });
            }

            setError(err.response?.data?.message || "Failed to process battle.");
            setBattling(false);
        }
    };

    const hpPercent = (current, max) => Math.max(0, Math.round((current / max) * 100));

    const hpColor = (percent) => {
        if (percent > 50) return "#4a9e6b";
        if (percent > 25) return "#c8922a";
        return "#c0392b";
    };

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2>Battle</h2>
                <Link to="/student" className="btn btn-outline-secondary">
                    Back to Dashboard
                </Link>
            </div>

            {loading && <p>Loading battle...</p>}
            {error && <div className="alert alert-danger">{error}</div>}

            {!loading && battleStatus && pet && (
                <div className="row g-4">
                    {/* Left - col-md-8 */}
                    <div className="col-md-8">
                        {/* Battle Scene + Controls Card */}
                        <div className="card shadow-sm p-4 mb-4">
                            <div className="d-flex justify-content-center gap-3 align-items-start" style={{ minHeight: "200px" }}>
                                {/* Pet - Left */}
                                <div style={{ width: "45%" }}>
                                    <div className="fw-bold mb-1">{pet.name}</div>
                                    <div className="small text-muted mb-1">
                                        HP {animatingRound ? animatingRound.petHP : battleResult ? battleResult.finalPetHP : battleStatus.petBattleHP}
                                    </div>
                                    <div className="progress mb-3" style={{ height: "8px" }}>
                                        <div
                                            className="progress-bar"
                                            style={{
                                                width: `${hpPercent(animatingRound ? animatingRound.petHP : battleResult ? battleResult.finalPetHP : battleStatus.petBattleHP, battleStatus.petBattleHP)}%`,
                                                backgroundColor: hpColor(hpPercent(animatingRound ? animatingRound.petHP : battleResult ? battleResult.finalPetHP : battleStatus.petBattleHP, battleStatus.petBattleHP))
                                            }}
                                        />
                                    </div>
                                    <div style={{ textAlign: "center" }}>
                                        <div className={petAttacking ? "pet-tackle" : ""}>
                                            <div className={petHurt ? "pet-hurt" : ""}>
                                                <div
                                                    style={(() => {
                                                        const hurting = petHurt && hurtSrc.pet;
                                                        const adj = hurting ? pet.hurtAdjust : null;
                                                        const facesLeft = (pet.artFacing === "left") !== Boolean(adj?.flipX);

                                                        return {
                                                            transform: facesLeft ? "scaleX(-1)" : "none",
                                                            translate: adj?.groundY != null
                                                                ? `0 ${(100 - adj.groundY).toFixed(1)}%`
                                                                : groundShift(pet.animationOffsets),
                                                            scale: adj?.scale ? String(adj.scale) : undefined,
                                                            display: "inline-block",
                                                            position: "relative",
                                                        };
                                                    })()}
                                                >
                                                    {/* The breathing and swaying live on a WRAPPER
                                                        around the art and the accessories, not on the
                                                        <img>. On the img alone the pet breathed while
                                                        anything equipped sat frozen beside it: a CSS
                                                        animation moves the element it is applied to and
                                                        its descendants, and the accessory layer was a
                                                        sibling, not a descendant.

                                                        It wraps the img tightly, so it is the same box
                                                        the accessory percentages were already resolving
                                                        against -- placement is unchanged. */}
                                                    <div
                                                        className="battle-breathe"
                                                        style={{ position: "relative", display: "block" }}
                                                    >
                                                        <img
                                                            src={petHurt && hurtSrc.pet ? hurtSrc.pet : `/assets/pets/${pet.species}.png`}
                                                            alt={pet.name}
                                                            style={{ maxHeight: "160px", objectFit: "contain", display: "block" }}
                                                        />

                                                        <div
                                                            style={{
                                                                position: "absolute",
                                                                inset: 0,
                                                                // the wrapper mirrors to correct the hurt sprite's facing;
                                                                // accessories were already correct, so undo it for them
                                                                transform:
                                                                    petHurt && hurtSrc.pet && pet.hurtAdjust?.flipX
                                                                        ? "scaleX(-1)"
                                                                        : "none",
                                                            }}
                                                        >
                                                            {ACCESSORY_SLOTS.map((slot) => {
                                                                const item = equipment[slot]?.shopItem;
                                                                if (!item?.imageKey) return null;
                                                                return (
                                                                    <img
                                                                        key={slot}
                                                                        src={item.imageKey}
                                                                        alt={item.name}
                                                                        className="pet-accessory"
                                                                        style={resolveAccessory(item, pet.animationOffsets, slot)}
                                                                    />
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Monster - Right */}
                                <div style={{ width: "45%", textAlign: "right" }}>
                                    <div className="fw-bold mb-1">{battleStatus.monster.name}</div>
                                    <div className="small text-muted mb-1">
                                        HP {animatingRound ? animatingRound.monsterHP : battleResult ? battleResult.finalMonsterHP : battleStatus.monster.currentHP}
                                    </div>
                                    <div className="progress mb-3" style={{ height: "8px" }}>
                                        <div
                                            className="progress-bar bg-danger"
                                            style={{ width: `${hpPercent(animatingRound ? animatingRound.monsterHP : battleResult ? battleResult.finalMonsterHP : battleStatus.monster.currentHP, battleStatus.monster.maxHP)}%` }}
                                        />
                                    </div>
                                    <div
                                        className="battle-stage"
                                        style={{ textAlign: "center", position: "relative" }}
                                    >
                                        <div className={`${monsterAttacking ? "monster-attack" : ""} ${battleResult?.petWon ? "monster-defeated" : ""}`}>
                                            <div className={monsterHurt ? "monster-hurt" : ""}>
                                                <div style={{
                                                    transform: battleStatus.monster.artFacing === "right" ? "scaleX(-1)" : "none",
                                                    translate: `0 ${(100 - (battleStatus.monster.groundY ?? 100)).toFixed(1)}%`,
                                                    display: "inline-block",
                                                }}>
                                                    <img
                                                        src={(monsterHurt || battleResult?.petWon) && hurtSrc.monster
                                                            ? hurtSrc.monster
                                                            : battleStatus.monster.imageKey}
                                                        alt={battleStatus.monster.name}
                                                        className={battleResult?.petWon ? "" : "battle-breathe"}
                                                        style={{ maxHeight: "160px", objectFit: "contain" }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                        {revealPhase && (
                                            <div className={`chest-reveal chest-${revealPhase}`}>
                                                <img
                                                    className="chest-img"
                                                    src={revealPhase === "open"
                                                        ? "/assets/effects/WoodenChest_Open.png"
                                                        : "/assets/effects/WoodenChest_Closed.png"}
                                                    alt="Treasure"
                                                />
                                                {revealPhase === "open" && battleResult?.reward?.itemImage && (
                                                    <img
                                                        className="chest-item"
                                                        src={battleResult.reward.itemImage}
                                                        alt={battleResult.reward.itemName}
                                                    />
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>

                            <hr />

                            {/* Controls */}
                            <div className="battle-controls d-flex justify-content-between align-items-center">
                                {/* One flex row so the label, the token art and
                                    the count share a centre line -- the art is
                                    1.4em tall and was sitting on the text
                                    baseline, which left it riding high against
                                    the label and the button.

                                    The wording changes with the state rather
                                    than always leading with "Daily Battle:".
                                    Once the free fight is gone, that label is
                                    answering a question nobody asked; what
                                    matters then is how many tokens are left. */}
                                <div className="battle-status-line">
                                    {!battleStatus.dailyBattleUsed ? (
                                        /* A badge rather than "label: value".
                                           The used state already reads as a
                                           badge with the token art in it, so
                                           plain text here left the two states
                                           looking like different kinds of
                                           thing. */
                                        <span className="battle-pill pill-ready">
                                            <i className="bi bi-lightning-charge-fill" aria-hidden="true" />
                                            Free battle ready
                                        </span>
                                    ) : (
                                        /* No "daily battle used" line: the
                                           absence of the green badge, plus a
                                           button reading "Use a Token", says
                                           it already.

                                           Zero is shown as a count rather than
                                           as advice -- tokens come from
                                           Training or the shop, and a student
                                           who has already automated every fact
                                           cannot act on being told to practise. */
                                        <>
                                            <span
                                                className={`battle-pill ${
                                                    battleStatus.tokensHeld > 0
                                                        ? "pill-tokens"
                                                        : "pill-spent"
                                                }`}
                                            >
                                                <img
                                                    className="token-icon"
                                                    src={BATTLE_TOKEN_IMAGE}
                                                    alt=""
                                                />
                                                {battleStatus.tokensHeld ?? 0} token
                                                {battleStatus.tokensHeld === 1 ? "" : "s"}
                                            </span>
                                        </>
                                    )}
                                </div>
                                <button
                                    className="btn btn-danger"
                                    onClick={handleAttack}
                                    disabled={battleStatus.canBattle === false || battling}
                                >
                                    {/* The disabled state is no longer "you
                                        have battled today" -- the daily battle
                                        being spent is only half of it. What
                                        stops them now is having nothing left
                                        to spend, which is what the label
                                        should say. */}
                                    {battling
                                        ? "Battling..."
                                        : battleStatus.canBattle === false
                                            ? "No Tokens"
                                            : battleStatus.dailyBattleUsed
                                                ? "Use a Token"
                                                : "Attack!"}
                                </button>
                            </div>
                        </div>

                        {/* Stats Row - nested inside col-md-8 */}
                        <div className="row g-4">
                            <div className="col-6">
                                <div className="card shadow-sm p-4">
                                    <h5 className="mb-3">Your Pet's Battle Stats</h5>
                                    <div className="d-flex gap-4">
                                        <div><StatIcon kind="str" /><span className="fw-semibold">STR:</span> {pet.strength}</div>
                                        <div><StatIcon kind="spd" /><span className="fw-semibold">SPD:</span> {pet.speed}</div>
                                        <div><StatIcon kind="def" /><span className="fw-semibold">DEF:</span> {pet.defense}</div>
                                    </div>
                                </div>
                            </div>
                            <div className="col-6">
                                <div className="card shadow-sm p-4">
                                    <h5 className="mb-3">Monster Stats</h5>
                                    <div className="d-flex gap-4">
                                        <div><StatIcon kind="str" /><span className="fw-semibold">STR:</span> {battleStatus.monster.attack}</div>
                                        <div><StatIcon kind="def" /><span className="fw-semibold">DEF:</span> {battleStatus.monster.defense}</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Right - Battle Log col-md-4 */}
                    <div className="col-md-4">
                        <div className="card shadow-sm p-4 h-100 d-flex flex-column" style={{ overflow: "hidden" }}>
    <h5 className="mb-2">Battle Log</h5>
    {displayedLog.length === 0 ? (
        <p className="text-muted mb-0">
            {battleStatus.canBattle === false
                ? "You have already battled today, and you have no battle tokens left."
                : battleStatus.dailyBattleUsed
                    ? "Your free battle is used — press Use a Token to fight again!"
                    : "Press Attack to start the battle!"}
        </p>
    ) : (
        <div style={{ flex: 1, position: "relative" }}>
            <ul ref={logRef} className="list-unstyled mb-0" style={{ position: "absolute", inset: 0, overflowY: "auto" }}>
                {displayedLog.map((line, i) => (
                    <li key={i} className="mb-1 small">{line}</li>
                ))}
            </ul>
        </div>
    )}
</div>

                    </div>
                </div>
            )}
        </div>
    );
}
