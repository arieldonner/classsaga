import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import api from "../../api/api";
import "./StudentPet.css";
import AnchorTuner from "../../components/dev/AnchorTuner";
import { ACCESSORY_SLOTS, resolveAccessory } from "../../utils/accessories";
import StatIcon from "../../components/StatIcon";
import { INVENTORY_FILTERS } from "../../utils/categories";


const withRoam = (offset, roamX) => {
  if (!offset) return offset;
  const o = { ...offset };
  if (o.left)  o.left  = `calc(${o.left} + ${roamX}px)`;
  if (o.right) o.right = `calc(${o.right} - ${roamX}px)`;
  return o;
};


const SLOT_ORDER = ["background", "headTop", "headSide", "eyes"];
const LOG_ICONS = {
    reward: "bi-arrow-up-circle-fill",
    cost: "bi-bag-fill",
    notice: "bi-exclamation-circle-fill",
    neutral: "bi-dot",
};

const SLOT_LABELS = {
    background: "Background",
    headSide: "Side",
    headTop: "Head",
    eyes: "Face",
};


// The care stats, defined once. They are rendered twice -- as a compact strip
// under the pet (visible from every tab) and as full labelled bars in the Care
// tab, beside the buttons that change them. Two renderings of one list, not
// two lists.
const CARE_STATS = [
    { key: "hunger", icon: "bi-egg-fried", label: "Hunger" },
    { key: "happiness", icon: "bi-emoji-smile-fill", label: "Happiness" },
    { key: "cleanliness", icon: "bi-droplet-fill", label: "Cleanliness" },
];

export default function StudentPet() {
    const [pet, setPet] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);
    const [actionError, setActionError] = useState("");
    const [messages, setMessages] = useState([]);
    const { user, updateUser } = useAuth();
    const [currentPoints, setCurrentPoints] = useState(user?.points ?? 0);
    const logRef = useRef(null);
    const [roamX, setRoamX] = useState(0);
    const [facing, setFacing] = useState("right");
    const [traveling, setTraveling] = useState(false);
    const roamXRef = useRef(0);      // avoids a stale-closure read in the scheduler
    const [reaction, setReaction] = useState("");
    const [activeTab, setActiveTab] = useState("care");
    const [inventory, setInventory] = useState([]);
    const [statChanges, setStatChanges] = useState({});
    const [ownedPets, setOwnedPets] = useState([]);
    const [feedEffect, setFeedEffect] = useState(null);
    const [brushEffect, setBrushEffect] = useState(null);
    const [showBall, setShowBall] = useState(false);
    const [bookEffect, setBookEffect] = useState(null);
    const [isEditingName, setIsEditingName] = useState(false);
    const [nameError, setNameError] = useState("");
    const [nameInput, setNameInput] = useState("");
    const [showLevelUp, setShowLevelUp] = useState(false);
    const [celebrating, setCelebrating] = useState(false);
    const [selectedInventoryCategory, setSelectedInventoryCategory] = useState("all");
    const [animationOffsets, setAnimationOffsets] = useState({});
    const [artFacing, setArtFacing] = useState("left");
    const [travelDur, setTravelDur] = useState(1.1);

    const busy = Boolean(reaction || feedEffect || showBall || brushEffect || bookEffect);
    const [tuning, setTuning] = useState(false);
    const [pending, setPending] = useState(null);
    const flipped = (facing === "right") !== (artFacing === "right");

    const ROAM_RANGE = 140;   // px each side of center

    const navigate = useNavigate();

    const [dailyStatus, setDailyStatus] = useState({
        feedUsed: false,
        playUsed: false,
        brushUsed: false,
    });

     const [equipment, setEquipment] = useState({
        background: null,
        accessory: null,
    });

    const bgKey = equipment.background?.shopItem?.imageKey;

    const petSceneStyle = bgKey
        ? { backgroundImage: `url(${bgKey})`, backgroundSize: "100% 100%", backgroundPosition: "center", backgroundRepeat: "no-repeat" }
        : { background: "var(--color-panel)" };

    const formatLogTime = (at) => {
        return new Date(at ?? Date.now()).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
        });
    };


    const tunerAccessories = ACCESSORY_SLOTS
        .map((slot) => {
            const item = equipment[slot]?.shopItem;
            if (!item) return null;

            const tuned = animationOffsets?.accessoryOverrides?.[item.name]?.[slot];
            const anchor = animationOffsets?.anchors?.[slot];

            return {
                slot,
                name: item.name,
                imageKey: item.imageKey,
                start: tuned ?? {
                    x: anchor?.x ?? "50%",
                    y: anchor?.y ?? "30%",
                    width: item.accessoryWidth ?? "20%",
                },
            };
        })
        .filter(Boolean);

    const fetchInventory = async () => {
        try {
            const res = await api.get("/api/inventory/my-items");
            setInventory(res.data);
        } catch (err) {
            console.error("Failed to load inventory");
        }
    };

    const fetchOwnedPets = async () => {
        try {
            const res = await api.get("/api/pets/my-pets");
            setOwnedPets(res.data);
        } catch (err) {
            console.error("Failed to load pets");
        }
    };

    const showStatChanges = (changes) => {
        setStatChanges(changes);

        setTimeout(() => {
            setStatChanges({});
        }, 8000);
    };

    const fetchEquipment = async () => {
        try {
            const res = await api.get("/api/inventory/equipment");
            setEquipment(res.data);
        } catch (err) {
            console.error("Failed to load equipment");
        }
    };

    const fetchPet = async () => {
            try {
                const res = await api.get("/api/pets/my-pet");
                setPet(res.data);
                setAnimationOffsets(res.data.animationOffsets || {});
                setArtFacing(res.data.artFacing || "left");
            } catch (err) {
                if (err.response?.status === 404) {
                    navigate("/student/choose-starter");
                } else {
                    setError(err.response?.data?.message || "Failed to load pet.");
                }
            } finally {
                setLoading(false);
            }
    };

    useEffect(() => {
        fetchPet();
        fetchInventory();
        fetchOwnedPets();
        fetchEquipment();
    }, []);

    useEffect(() => {
        const fetchDailyStatus = async () => {
            try {
            const res = await api.get("/api/pets/daily-status");
            setDailyStatus(res.data);
            } catch (err) {
            console.error("Failed to load daily status");
            }
        };

        fetchDailyStatus();
    }, []);

    useEffect(() => {
        setMessages(pet?.activityLog ?? []);
    }, [pet]);

    useEffect(() => {
        if (!pet?._id) return;
        setOwnedPets((prev) =>
            prev.map((owned) => (owned._id === pet._id ? { ...owned, ...pet } : owned))
        );
    }, [pet]);

    useEffect(() => {
        if (logRef.current) {
            logRef.current.scrollTop = 0;
        }
    }, [messages]);

    useEffect(() => {
        if (busy || tuning) { setTraveling(false); return; }
        let nextId, travelId;

        const schedule = () => {
            nextId = setTimeout(() => {
            const target = Math.round((Math.random() * 2 - 1) * ROAM_RANGE);
            const dist   = Math.abs(target - roamXRef.current);
            const dur    = Math.min(1.1, Math.max(0.6, dist / 130));   // ~130px/s

            setFacing(target > roamXRef.current ? "right" : "left");
            roamXRef.current = target;
            setRoamX(target);
            setTravelDur(dur);

            setTraveling(true);
            travelId = setTimeout(() => setTraveling(false), dur * 1000);   // was hardcoded 1100


            schedule();
            }, 3000 + Math.random() * 4000);                            // 3–7s, aperiodic
        };

        schedule();
        return () => { clearTimeout(nextId); clearTimeout(travelId); };
        }, [busy, tuning]);

    useEffect(() => {
        if (busy) setFacing("left");
    }, [busy]);


    const handleFeed = async () => {
        if (pending === "feed") return;
        setPending("feed");
        setActionError("");

        try {
            const previousLevel = pet.level;
            const previousHunger = pet.hunger;
            const previousExperience = pet.experience;
            
            const res = await api.post("/api/pets/feed");
            setPet(res.data.pet);
            setCurrentPoints(res.data.points);
            updateUser({ points: res.data.points });

            setDailyStatus((prev) => ({
            ...prev,
            feedUsed: true,
            }));

            const hungerIncrease = res.data.pet.hunger - previousHunger;

            const xpGain = res.data.pet.level > previousLevel
                ? (100 - previousExperience) + res.data.pet.experience
                : res.data.pet.experience - previousExperience;

            const actionMessage =
                res.data.actionType === "free"
                    ? `Fed ${res.data.pet.name} (Free) • Hunger +${hungerIncrease}`
                    : `Fed ${res.data.pet.name} (-10 pts) • Hunger +${hungerIncrease}`;

            showStatChanges({ hunger: hungerIncrease, experience: xpGain });

            if (res.data.pet.level > previousLevel) {
                triggerLevelUp();
            }
            setFeedEffect("/assets/effects/PetFood.png");
            setTimeout(() => {
                setFeedEffect(null);
                setReaction("react-feed");
                setTimeout(() => setReaction(""), 800);
            }, 2500);

        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to feed pet.");
        } finally {
            setPending(null);
        }
    };

    const handlePlay = async () => {
        if (pending === "play") return;
        setPending("play");
        setActionError("");

        try {
            const previousLevel = pet.level;
            const previousHappiness = pet.happiness;
            const previousExperience = pet.experience;

            const res = await api.post("/api/pets/play");
            setPet(res.data.pet);
            setCurrentPoints(res.data.points);
            updateUser({ points: res.data.points });

            setDailyStatus((prev) => ({
            ...prev,
            playUsed: true,
            }));

            const happinessIncrease = res.data.pet.happiness - previousHappiness;

            const xpGain = res.data.pet.level > previousLevel
                ? (100 - previousExperience) + res.data.pet.experience
                : res.data.pet.experience - previousExperience;

            const actionMessage =
                res.data.actionType === "free"
                    ? `Played with ${res.data.pet.name} (Free) • Happiness +${happinessIncrease}`
                    : `Played with ${res.data.pet.name} (-10 pts) • Happiness +${happinessIncrease}`;

            showStatChanges({ happiness: happinessIncrease, experience: xpGain });

            if (res.data.pet.level > previousLevel) {
                triggerLevelUp();
            }

            setShowBall(true);
            setTimeout(() => {
                setShowBall(false);
                setReaction("react-play");
                setTimeout(() => setReaction(""), 800);
            }, 2500);
        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to play with pet.");
        } finally {
            setPending(null);
        }
    };

    const handleBrush = async () => {
        if (pending === "brush") return;
        setPending("brush");
        setActionError("");

        try {
            const previousLevel = pet.level;
            const previousCleanliness = pet.cleanliness;   
            const previousExperience = pet.experience; 

            const res = await api.post("/api/pets/brush");
            setPet(res.data.pet);
            setCurrentPoints(res.data.points);
            updateUser({ points: res.data.points });

            setDailyStatus((prev) => ({
            ...prev,
            brushUsed: true,
            }));

            const cleanlinessIncrease = res.data.pet.cleanliness - previousCleanliness;

            const xpGain = res.data.pet.level > previousLevel
                ? (100 - previousExperience) + res.data.pet.experience
                : res.data.pet.experience - previousExperience;

            const actionMessage =
                res.data.actionType === "free"
                    ? `Brushed ${res.data.pet.name} (Free) • Cleanliness +${cleanlinessIncrease}`
                    : `Brushed ${res.data.pet.name} (-10 pts) • Cleanliness +${cleanlinessIncrease}`;

            showStatChanges({ cleanliness: cleanlinessIncrease, experience: xpGain });

            if (res.data.pet.level > previousLevel) {
                triggerLevelUp();
            }

            setBrushEffect("/assets/effects/HairBrush.png");
            setTimeout(() => {
                setBrushEffect(null);
                setReaction("react-brush");
                setTimeout(() => setReaction(""), 800);
            }, 2500);
        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to brush pet.");
        } finally {
            setPending(null);
        }
    };

    const handleUseItem = async (inventoryItem) => {
        setActionError("");
        // Deliberately does NOT switch tabs. The XP bar and the care stats are
        // both visible from every tab now, so there is nothing to jump to --
        // and jumping made using several items in a row needlessly tedious.

        try {
            const previousPet = { ...pet };
            const res = await api.post("/api/inventory/use", {
                inventoryItemId: inventoryItem._id,
            });

            const updatedPet = res.data.pet;
            const item = inventoryItem.shopItem;

            setTimeout(() => {
                setPet(updatedPet);
                if (item.animationType === "feed") {
                    setFeedEffect(item.imageKey);
                    setTimeout(() => setFeedEffect(null), 2500);
                } else if (item.animationType === "play") {
                    setShowBall(true);
                    setTimeout(() => setShowBall(false), 2500);
                } else if (item.animationType === "brush") {
                    setBrushEffect(item.imageKey);
                    setTimeout(() => setBrushEffect(null), 2500);
                } else if (item.animationType === "book") {
                    setBookEffect(item.imageKey);
                    setTimeout(() => setBookEffect(null), 2500);
                }
            }, 100);
            await fetchInventory();

            const messages = [`Used ${item.name} on ${updatedPet.name}`];

            const changes = {};

            if (updatedPet.hunger > previousPet.hunger) {
                messages.push(`Hunger +${updatedPet.hunger - previousPet.hunger}`);
                changes.hunger = updatedPet.hunger - previousPet.hunger;
            }

            if (updatedPet.happiness > previousPet.happiness) {
                messages.push(`Happiness +${updatedPet.happiness - previousPet.happiness}`);
                changes.happiness = updatedPet.happiness - previousPet.happiness;
            }

            if (updatedPet.cleanliness > previousPet.cleanliness) {
                messages.push(`Cleanliness +${updatedPet.cleanliness - previousPet.cleanliness}`);
                changes.cleanliness = updatedPet.cleanliness - previousPet.cleanliness;
            }

            if (updatedPet.experience > previousPet.experience) {
                messages.push(`XP +${updatedPet.experience - previousPet.experience}`);
                changes.experience = item.xpValue;
            }

            if (updatedPet.strength > previousPet.strength) {
                messages.push(`STR +${updatedPet.strength - previousPet.strength}`);
                changes.strength = item.strengthValue;
            }

            if (updatedPet.speed > previousPet.speed) {
                messages.push(`SPD +${updatedPet.speed - previousPet.speed}`);
                changes.speed = item.speedValue;
            }

            if (updatedPet.defense > previousPet.defense) {
                messages.push(`DEF +${updatedPet.defense - previousPet.defense}`);
                changes.defense = item.defenseValue;
            }


            if (updatedPet.level > previousPet.level) {
                triggerLevelUp();
            }

            showStatChanges(changes);

        } catch (err) {
            console.error(err.response?.data?.message);
        }
    };

    const handleEquipItem = async (inventoryItem, slot) => {
        try {
            const res = await api.post("/api/inventory/equip", {
                inventoryItemId: inventoryItem._id,
                slot,
            });

            await fetchEquipment();

        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to equip item.");
        }
    };

    const slotOfItem = (shopItemId) =>
        SLOT_ORDER.find((s) => equipment[s]?.shopItem?._id === shopItemId);

    const handleUnequipItem = async (slot) => {
        setActionError("");

        try {
            const res = await api.post("/api/inventory/unequip", { slot });

            await fetchEquipment();
        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to unequip item.");
        }
    };

    const handleSwitchPet = async (petId) => {
        setActionError("");
        setStatChanges({});
        
        try {
            const res = await api.patch(`/api/pets/${petId}/activate`);

            await fetchPet();
            await fetchOwnedPets();
            await fetchEquipment();

            setActiveTab("care");
        } catch (err) {
            setActionError(err.response?.data?.message || "Failed to switch pet.");
        }
    };

    const handleRenamePet = async () => {
        if (!nameInput.trim()) return setIsEditingName(false);

        try {
            const res = await api.patch(`/api/pets/${pet._id}/rename`, { name: nameInput });
            setPet(res.data);
            setNameError("");
            setIsEditingName(false);
        } catch (err) {
            setNameError(err.response?.data?.message || "Failed to rename pet.");
        }
    };

    const triggerLevelUp = () => {
        setShowLevelUp(true);
        setCelebrating(true);
        setTimeout(() => setCelebrating(false), 1400);
        setTimeout(() => setShowLevelUp(false), 4500);
    };

    const statColor = (value) => {
        if (value >= 60) return "#4a9e6b";
        if (value >= 30) return "#c8922a";
        return "#c0392b";
    };

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2>My Pet</h2>
                <Link to="/student" className="btn btn-outline-secondary">
                Back to Dashboard
                </Link>
            </div>

            {loading && <p>Loading pet...</p>}
            {error && <div className="alert alert-danger">{error}</div>}

            {!loading && !error && pet && (
                <>
                    <div className="row g-4 mb-4">
                        {/* Pet Card */}
                        <div className="col-md-6">
                            {/* h-100 to match the card beside it, which has
                                always had it. Without it this card stopped at
                                its own content while the other stretched to the
                                row height, so whichever was taller overhung the
                                other by however much the difference was. */}
                            <div className="card shadow-sm p-4 h-100">
                                <div className="pet-scene-wrapper position-relative">
                                    {activeTab === "inventory" && (
                                        <div className="equipment-slots">
                                            {SLOT_ORDER.map((slot) => (
                                                <div
                                                    key={slot}
                                                    className={`equipment-slot ${equipment[slot] ? "filled" : ""}`}
                                                    onClick={() => equipment[slot] && handleUnequipItem(slot)}
                                                >
                                                    <div className="slot-icon">
                                                        {equipment[slot]?.shopItem?.imageKey && (
                                                            <img
                                                                src={equipment[slot].shopItem.imageKey}
                                                                alt={equipment[slot].shopItem.name}
                                                                className="slot-img"
                                                            />
                                                        )}
                                                    </div>
                                                    <div className="slot-label">{SLOT_LABELS[slot]}</div>
                                                    <div className="slot-value">{equipment[slot]?.shopItem?.name || "Empty"}</div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                    <div
                                        className="border rounded d-flex align-items-center justify-content-center"
                                        style={{ height: "500px", ...petSceneStyle }}
                                    >
                                        <div
                                            className={`pet-roamer ${traveling && !busy ? "traveling" : ""}`}
                                            style={{
                                                "--travel-dur": `${travelDur}s`,
                                                translate: tuning ? "0px 0" : `${roamX}px 0`,
                                                scale:     tuning ? "1 1"   : (flipped ? "-1 1" : "1 1"),
                                            }}
                                        >
                                            <div className="pet-shadow" style={animationOffsets?.shadow} />
                                            <div className={`pet-container ${celebrating ? "celebrating" : ""} ${reaction} ${feedEffect ? "eating" : ""} ${showBall ? "playing" : ""} ${brushEffect ? "brushing" : ""} ${bookEffect ? "playing" : ""}`  }>
                                                <div className={`pet-sprite ${tuning ? "" : "pet-idle"}`}>
                                                    <img
                                                        src={`/assets/pets/${pet.species}.png`}
                                                        alt="Pet"
                                                        className="img-fluid"
                                                        style={{ maxHeight: "340px" }}
                                                    />

                                                    {!tuning && ACCESSORY_SLOTS.map((slot) => {
                                                        const item = equipment[slot]?.shopItem;
                                                        if (!item?.imageKey) return null;
                                                        return (
                                                            <img
                                                                key={slot}
                                                                src={item.imageKey}
                                                                alt={item.name}
                                                                className="pet-accessory"
                                                                style={resolveAccessory(item, animationOffsets, slot)}
                                                            />
                                                        );
                                                    })}
                                                    {import.meta.env.DEV && (
                                                        <AnchorTuner
                                                            anchors={animationOffsets?.anchors}
                                                            species={pet.species}
                                                            onVisibilityChange={setTuning}
                                                            accessories={tunerAccessories}
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                {feedEffect && (
                                    <img 
                                        src={feedEffect} 
                                        alt="Food" 
                                        className="pet-food-anim" 
                                        style={withRoam(animationOffsets?.feed,  roamX)}
                                    />
                                )}
                                {showBall && (
                                    <img
                                        src="/assets/effects/BallOfSlime.png"
                                        alt="Ball"
                                        className="pet-ball-anim"
                                        style={withRoam(animationOffsets?.ball,  roamX)}
                                    />
                                )}
                                {brushEffect && (
                                    <img
                                        src={brushEffect}
                                        alt="Brush"
                                        className="pet-brush-anim"
                                        style={withRoam(animationOffsets?.brush, roamX)}
                                    />
                                )}
                                {bookEffect && (
                                    <img
                                        src={bookEffect}
                                        alt="Book"
                                        className="pet-book-anim"
                                        style={withRoam(animationOffsets?.book,  roamX)}
                                    />
                                )}
                                {showLevelUp && (
                                    <div className="level-up-anim">Level {pet.level}!</div>
                                )}
                                </div>

                                {/* Care stats sit with the pet rather than inside
                                    the Care tab, because being tab content is
                                    the only reason using an item had to jump
                                    back to that tab to show its effect -- and
                                    that jump is what made using several items
                                    in a row tedious.
                                  *
                                  * One compact strip INSIDE the pet card, not
                                  * three stacked label-and-bar groups in a card
                                  * of their own: that added about 180px under an
                                  * already 500px scene and threw the column out
                                  * of proportion. This is roughly 40px. */}
                                <div className="pet-care-strip">
                                    {CARE_STATS.map(({ key, icon, label }) => (
                                        <div
                                            className="pet-care-stat"
                                            key={key}
                                            title={`${label}: ${pet[key]} of 100`}
                                        >
                                            <i className={`bi ${icon}`} aria-hidden="true" />

                                            <div
                                                className="pet-care-track"
                                                role="img"
                                                aria-label={`${label} ${pet[key]} of 100`}
                                            >
                                                <div
                                                    className="pet-care-fill"
                                                    style={{
                                                        width: `${pet[key]}%`,
                                                        backgroundColor: statColor(pet[key]),
                                                    }}
                                                />
                                            </div>

                                            <span className="pet-care-value">{pet[key]}</span>

                                            {statChanges[key] > 0 && (
                                                <span className="pet-care-delta">+{statChanges[key]}</span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        {/* Stats / Inventory Card */}
                        <div className="col-md-6">
                            <div className="card shadow-sm p-4 h-100">

                                {/* Top Header Row */}
                                <div className="d-flex justify-content-between align-items-start mb-3">
                                    <div>
                                        {isEditingName ? (
                                            <div className="mb-1">
                                                <div className="d-flex align-items-center gap-2">
                                                    <input
                                                        className={`form-control form-control-sm ${nameError ? "is-invalid" : ""}`}
                                                        style={{ maxWidth: "160px" }}
                                                        value={nameInput}
                                                        onChange={(e) => { setNameInput(e.target.value); setNameError(""); }}
                                                        onKeyDown={(e) => e.key === "Enter" && handleRenamePet()}
                                                        autoFocus
                                                        maxLength={20}
                                                    />
                                                    <button className="btn btn-sm btn-primary" onClick={handleRenamePet}>Save</button>
                                                    <button
                                                        className="btn btn-sm btn-outline-secondary"
                                                        onClick={() => { setIsEditingName(false); setNameError(""); }}
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>

                                                {nameError && (
                                                    <div className="text-danger small mt-1">{nameError}</div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="d-flex align-items-center gap-2 mb-1">
                                                <h3 className="mb-0">{pet.name}</h3>
                                                {!pet.renameLocked && (
                                                    <button
                                                        className="btn btn-sm"
                                                        onClick={() => { setNameInput(pet.name); setIsEditingName(true); }}
                                                        title="Rename pet"
                                                        style={{ color: "var(--color-border)", background: "none", border: "none", padding: "0 4px" }}
                                                    >
                                                        <i className="bi bi-pencil-fill" style={{ fontSize: "0.8rem" }}></i>
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                        <p className="text-muted mb-1">Species: {pet.species}</p>

                                        <p className="mb-1">
                                            <strong>Level:</strong> {pet.level}
                                        </p>
                                    </div>

                                    {/* A segmented control rather than three
                                        Bootstrap outline buttons: these are the
                                        main navigation of this card and were
                                        reading as small secondary controls.
                                        Built from one list so the three cannot
                                        drift apart. */}
                                    <div className="pet-tabs" role="tablist" aria-label="Pet sections">
                                        {[
                                            { key: "care", label: "Care", icon: "bi-heart-fill" },
                                            { key: "inventory", label: "Inventory", icon: "bi-backpack-fill" },
                                            { key: "pets", label: "Pets", icon: "bi-collection-fill" },
                                        ].map(({ key, label, icon }) => (
                                            <button
                                                key={key}
                                                type="button"
                                                role="tab"
                                                aria-selected={activeTab === key}
                                                className={`pet-tab ${activeTab === key ? "is-active" : ""}`}
                                                onClick={() => setActiveTab(key)}
                                            >
                                                <i className={`bi ${icon}`} aria-hidden="true" />
                                                <span>{label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <div className="mb-3">
                                    <label className="form-label fw-semibold">
                                        XP ({pet.experience} / 100)
                                        {statChanges.experience > 0 && (
                                            <span className="text-success ms-2">+{statChanges.experience}</span>
                                        )}
                                    </label>

                                    <div className="progress">
                                        <div
                                            className="progress-bar bg-info"
                                            role="progressbar"
                                            style={{ width: `${pet.experience}%` }}
                                            aria-valuenow={pet.experience}
                                            aria-valuemin="0"
                                            aria-valuemax="100"
                                        >
                                            {pet.experience}
                                        </div>
                                    </div>
                                </div>
                                {/* All three panels are rendered into the SAME grid cell, so this
                                    container is always as tall as the tallest of them and the card
                                    stops resizing when you switch tabs. A min-height would have done
                                    it too, but only until someone added a row to one panel. */}
                                <div className="pet-tab-panels">

                                <div className={`pet-tab-panel pet-tab-panel--care ${activeTab === "care" ? "is-active" : ""}`}>
                                        <div className="mb-4">
                                            <h5 className="mb-2">Battle Stats</h5>

                                            <div className="d-flex gap-4 flex-wrap">
                                                <div>
                                                    <StatIcon kind="str" /><span className="fw-semibold">STR:</span> {pet.strength}
                                                    {statChanges.strength && (
                                                        <span className="text-success ms-2">+{statChanges.strength}</span>
                                                    )}
                                                </div>

                                                <div>
                                                    <StatIcon kind="spd" /><span className="fw-semibold">SPD:</span> {pet.speed}
                                                    {statChanges.speed && (
                                                        <span className="text-success ms-2">+{statChanges.speed}</span>
                                                    )}
                                                </div>

                                                <div>
                                                    <StatIcon kind="def" /><span className="fw-semibold">DEF:</span> {pet.defense}
                                                    {statChanges.defense && (
                                                        <span className="text-success ms-2">+{statChanges.defense}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* The full bars, next to the buttons
                                            that move them -- the strip under the
                                            pet answers "how is my pet?", these
                                            answer "what am I about to change?".
                                            Same list, so they cannot diverge. */}
                                        {CARE_STATS.map(({ key, label }) => (
                                            <div className="mb-3" key={key}>
                                                <label className="form-label fw-semibold">
                                                    {label}{" "}
                                                    {statChanges[key] > 0 && (
                                                        <span className="text-success ms-2">
                                                            +{statChanges[key]}
                                                        </span>
                                                    )}
                                                </label>
                                                <div className="progress">
                                                    <div
                                                        className="progress-bar"
                                                        role="progressbar"
                                                        style={{
                                                            width: `${pet[key]}%`,
                                                            backgroundColor: statColor(pet[key]),
                                                        }}
                                                    >
                                                        {pet[key]}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}

                                        {actionError && (
                                            <div className="alert alert-danger mt-3">
                                                {actionError}
                                            </div>
                                        )}

                                        <div className="pet-care-actions mt-3 d-flex gap-2 flex-wrap">
                                            <button
                                                className="btn btn-success"
                                                onClick={handleFeed}
                                                disabled={pending === "feed" || (dailyStatus.feedUsed && currentPoints < 10)}
                                            >
                                                {pending === "feed"
                                                    ? <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true" />
                                                    : <img src="/assets/effects/PetFood.png" alt="" className="btn-sprite" style={{ height: "32px" }} />}
                                                {dailyStatus.feedUsed ? "Feed (10 pts)" : "Feed (Free)"}
                                            </button>

                                            <button
                                                className="btn btn-primary"
                                                onClick={handlePlay}
                                                disabled={pending === "play" || (dailyStatus.playUsed && currentPoints < 10)}
                                            >
                                                {pending === "play"
                                                    ? <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true" />
                                                    : <img src="/assets/effects/BallOfSlime.png" alt="" className="btn-sprite" style={{ height: "26px" }} />}
                                                {dailyStatus.playUsed ? "Play (10 pts)" : "Play (Free)"}
                                            </button>

                                            <button
                                                className="btn btn-secondary"
                                                onClick={handleBrush}
                                                disabled={pending === "brush" || (dailyStatus.brushUsed && currentPoints < 10)}
                                            >
                                                {pending === "brush"
                                                    ? <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true" />
                                                    : <img src="/assets/effects/HairBrush.png" alt="" className="btn-sprite" style={{ height: "22px" }} />}
                                                {dailyStatus.brushUsed ? "Brush (10 pts)" : "Brush (Free)"}
                                            </button>
                                        </div>
                                </div>

                                {/* INVENTORY TAB */}
                                <div className={`pet-tab-panel pet-tab-panel--inventory ${activeTab === "inventory" ? "is-active" : ""}`}>
                                        <h5 className="mb-3">Inventory</h5>

                                        {/* Pills, not a btn-group. A joined
                                            group reads as one control divided
                                            into cells, so cells of different
                                            widths look broken -- and "All" next
                                            to "Backgrounds" is never going to
                                            be even. Separate pills read as
                                            tags, where uneven widths are
                                            simply what words do.
                                          *
                                          * The counts are the real upgrade:
                                          * they say where the items are
                                          * without clicking through each
                                          * filter to find out. */}
                                        <div className="filter-pills mb-3">
                                            {INVENTORY_FILTERS.map(({ key, label }) => {
                                                const count =
                                                    key === "all"
                                                        ? inventory.length
                                                        : inventory.filter(
                                                              (inv) => inv.shopItem?.category === key
                                                          ).length;

                                                return (
                                                    <button
                                                        key={key}
                                                        type="button"
                                                        aria-pressed={selectedInventoryCategory === key}
                                                        className={`filter-pill ${
                                                            selectedInventoryCategory === key ? "is-active" : ""
                                                        } ${count === 0 ? "is-empty" : ""}`}
                                                        onClick={() => setSelectedInventoryCategory(key)}
                                                    >
                                                        {label}
                                                        <span className="filter-pill-count">{count}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        {inventory.length === 0 ? (
                                            <p className="mb-0">You do not own any items yet.</p>
                                        ) : inventory.filter(
                                              (inv) =>
                                                  selectedInventoryCategory === "all" ||
                                                  inv.shopItem?.category === selectedInventoryCategory
                                          ).length === 0 ? (
                                            <p className="text-muted mb-0">
                                                Nothing in this category yet.
                                            </p>
                                        ) : (
                                            <div className="inventory-grid tab-scroll">
                                                {inventory
                                                .filter(inv => selectedInventoryCategory === "all" || inv.shopItem?.category === selectedInventoryCategory)
                                                .map((inv) => {
                                                    const item = inv.shopItem;

                                                    return (
                                                        <div className="inventory-tile" key={inv._id}>
                                                            <div className="tile-image">
                                                                {item.imageKey ? (
                                                                    <img
                                                                        src={item.imageKey}
                                                                        alt={item.name}
                                                                        className="tile-img"
                                                                    />
                                                                ) : (
                                                                    item.name
                                                                )}
                                                            </div>

                                                            {item.itemType === "consumable" && (
                                                                <span className="tile-quantity">
                                                                    x{inv.quantity}
                                                                </span>
                                                            )}

                                                            <div className="tile-name">
                                                                {item.name}
                                                            </div>

                                                            <div className="tile-effect">
                                                                {item.itemType === "consumable" ? (
                                                                    <>
                                                                        {item.effectType !== "none" && (
                                                                            <div>
                                                                                {item.effectType} +{item.effectValue}
                                                                            </div>
                                                                        )}

                                                                        {item.xpValue > 0 && (
                                                                            <div>
                                                                                XP +{item.xpValue}
                                                                            </div>
                                                                        )}

                                                                        {(item.strengthValue > 0 ||
                                                                            item.speedValue > 0 ||
                                                                            item.defenseValue > 0) && (
                                                                            <div>
                                                                                {item.strengthValue > 0 && `STR +${item.strengthValue} `}
                                                                                {item.speedValue > 0 && `SPD +${item.speedValue} `}
                                                                                {item.defenseValue > 0 && `DEF +${item.defenseValue}`}
                                                                            </div>
                                                                        )}
                                                                    </>
                                                                ) : item.itemType === "token" ? (
                                                                    <div>One extra battle</div>
                                                                ) : (
                                                                    <div>{item.equipSlots?.join(", ")}</div>
                                                                )}
                                                            </div>

                                                            <div className="tile-actions">
                                                                {/* Tokens are spent by the battle
                                                                    route, not used on the pet, so
                                                                    they link there instead of
                                                                    offering a Use button that
                                                                    would do nothing. */}
                                                                {item.itemType === "token" && (
                                                                    <Link
                                                                        className="btn btn-sm btn-outline-primary w-100"
                                                                        to="/student/battle"
                                                                    >
                                                                        Go to Battle
                                                                    </Link>
                                                                )}

                                                                {item.itemType === "consumable" && (
                                                                    <button
                                                                        className="btn btn-sm btn-success w-100"
                                                                        onClick={() => handleUseItem(inv)}
                                                                    >
                                                                        Use
                                                                    </button>
                                                                )}

                                                                {item.itemType === "cosmetic" && (() => {
                                                                    const current = slotOfItem(item._id);

                                                                    if (!current) {
                                                                        return item.equipSlots?.map((slot) => (
                                                                            <button
                                                                                key={slot}
                                                                                className="btn btn-sm btn-outline-primary w-100 mb-1"
                                                                                onClick={() => handleEquipItem(inv, slot)}
                                                                            >
                                                                                {item.equipSlots.length > 1 ? `Equip · ${SLOT_LABELS[slot]}` : "Equip"}
                                                                            </button>
                                                                        ));
                                                                    }

                                                                    return (
                                                                        <>
                                                                            {item.equipSlots
                                                                                ?.filter((slot) => slot !== current)
                                                                                .map((slot) => (
                                                                                    <button
                                                                                        key={slot}
                                                                                        className="btn btn-sm btn-outline-primary w-100 mb-1"
                                                                                        onClick={() => handleEquipItem(inv, slot)}
                                                                                    >
                                                                                        Move · {SLOT_LABELS[slot]}
                                                                                    </button>
                                                                                ))}
                                                                            <button
                                                                                className="btn btn-sm btn-outline-danger w-100"
                                                                                onClick={() => handleUnequipItem(current)}
                                                                            >
                                                                                Unequip
                                                                            </button>
                                                                        </>
                                                                    );
                                                                })()}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                </div>

                                <div className={`pet-tab-panel pet-tab-panel--pets ${activeTab === "pets" ? "is-active" : ""}`}>
                                        <h5 className="mb-3">My Pets</h5>

                                        {ownedPets.length === 0 ? (
                                            <p className="mb-0">You do not own any pets yet.</p>
                                        ) : (
                                            <div className="inventory-grid tab-scroll">
                                                {ownedPets.map((ownedPet) => (
                                                    <div className="inventory-tile" key={ownedPet._id}>
                                                        <div className="tile-image">
                                                            <img
                                                                src={`/assets/pets/${ownedPet.species}.png`}
                                                                alt={ownedPet.name}
                                                                className="tile-img"
                                                            />
                                                        </div>

                                                        <div className="tile-name">
                                                            {ownedPet.name}
                                                        </div>

                                                        <div className="tile-effect">
                                                            <div>Level {ownedPet.level}</div>
                                                        </div>

                                                        <div className="tile-actions">
                                                            {ownedPet.isActive ? (
                                                                <button
                                                                    className="btn btn-sm btn-secondary w-100"
                                                                    disabled
                                                                >
                                                                    Active
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    className="btn btn-sm btn-outline-primary w-100"
                                                                    onClick={() => handleSwitchPet(ownedPet._id)}
                                                                >
                                                                    Switch
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                </div>
                                </div>
                            </div>
                        </div>
                    </div>


                    {/* Activity Log */}
                    <div className="card shadow-sm p-4">
                        <h5 className="mb-2">Activity Log</h5>

                        <div ref={logRef} className="activity-log">
                            {messages.length === 0 ? (
                                <p className="text-muted mb-0">No recent activity.</p>
                            ) : (
                                [...messages].reverse().map((msg, idx) => (
                                    <div key={msg._id ?? idx} className={`activity-row activity-${msg.type ?? "neutral"}`}>
                                        <i className={`bi ${LOG_ICONS[msg.type] ?? LOG_ICONS.neutral} me-2`} aria-hidden="true" />
                                        <span className="activity-time">{formatLogTime(msg.at)}</span>
                                        <span className="activity-text">{msg.text}</span>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}