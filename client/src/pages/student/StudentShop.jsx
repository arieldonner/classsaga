import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import api from "../../api/api";
import RewardPopup from "../../components/RewardPopup";
import "./StudentShop.css";
import { SHOP_FILTERS } from "../../utils/categories";

export default function StudentShop() {
    const { user, updateUser } = useAuth();

    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [purchase, setPurchase] = useState(null);
    const [currentPoints, setCurrentPoints] = useState(user?.points ?? 0);
    const [inventory, setInventory] = useState([]);
    const [ownedPets, setOwnedPets] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState("all");
    const [buyingId, setBuyingId] = useState(null);
    const [studentLevel, setStudentLevel] = useState(null);

    useEffect(() => {
        const fetchShopData = async () => {
            try {
                const itemsRes = await api.get("/api/shop/items");
                setItems(itemsRes.data);

                const inventoryRes = await api.get("/api/inventory/my-items");
                setInventory(inventoryRes.data);

                const levelRes = await api.get("/api/pets/my-level");
                setStudentLevel(levelRes.data);
            } catch (err) {
                setError(err.response?.data?.message || "Failed to load shop.");
            } finally {
                setLoading(false);
            }
        };

        fetchShopData();
            }, []);

            useEffect(() => {
            const fetchPets = async () => {
                try {
                    const res = await api.get("/api/pets/my-pets");
                    setOwnedPets(res.data);
                } catch (err) {
                    console.error("Failed to load pets");
                }
            };

            fetchPets();
        }, []);

    const isOwnedPermanently = (item) => {
        if (item.itemType === "pet") {
            return ownedPets.some((p) => p.species === item.petSpecies);
        }

        if (item.itemType === "cosmetic") {
            return (getInventoryForItem(item._id)?.quantity || 0) > 0;
        }

        return false;
    };

    const getInventoryForItem = (itemId) => {
        return inventory.find((inv) => inv.shopItem?._id === itemId);
    };

    const fetchInventory = async () => {
        const res = await api.get("/api/inventory/my-items");
        setInventory(res.data);
    };

    const fetchOwnedPets = async () => {
        const res = await api.get("/api/pets/my-pets");
        setOwnedPets(res.data);
    };

    const handleBuy = async (shopItemId) => {
        if (buyingId) return;

        setError("");
        setBuyingId(shopItemId);

        try {
            const res = await api.post("/api/shop/buy", { shopItemId });

            setCurrentPoints(res.data.points);
            updateUser({ points: res.data.points });
            if (res.data.pet) {
                await fetchOwnedPets();
            } else {
                await fetchInventory();
            }

            const bought = items.find((i) => i._id === shopItemId);
            setPurchase({
                name: bought?.name || "Item",
                imageKey: bought?.imageKey,
                message: res.data.message || "Purchase successful.",
            });
            setTimeout(() => setPurchase(null), 2600);
        } catch (err) {
            setError(err.response?.data?.message || "Failed to buy item.");
        } finally {
            setBuyingId(null);
        }
    };

    return (
        <div className="container py-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                    <h2 className="mb-1">Shop</h2>
                    <p className="mb-0 text-muted">
                        {studentLevel && <>Student Level {studentLevel.level} • </>}
                        Points: {currentPoints}
                    </p>
                </div>

                <Link to="/student" className="btn btn-outline-secondary">
                    Back to Dashboard
                </Link>
            </div>

            {purchase && (
                <RewardPopup
                    image={purchase.imageKey}
                    imageAlt={purchase.name}
                    title={purchase.name}
                    subtitle={purchase.message}
                    onClose={() => setPurchase(null)}
                />
            )}

            {loading && <p>Loading shop...</p>}

            {error && <div className="alert alert-danger">{error}</div>}


            {/* Same filter pills as the inventory on the pet page, from the
                same category list. The counts say how much is on offer in each
                category without clicking through them. */}
            <div className="filter-pills mb-3">
                {SHOP_FILTERS.map(({ key, label }) => {
                    const count =
                        key === "all"
                            ? items.length
                            : items.filter((item) => item.category === key).length;

                    return (
                        <button
                            key={key}
                            type="button"
                            aria-pressed={selectedCategory === key}
                            className={`filter-pill ${selectedCategory === key ? "is-active" : ""} ${
                                count === 0 ? "is-empty" : ""
                            }`}
                            onClick={() => setSelectedCategory(key)}
                        >
                            {label}
                            <span className="filter-pill-count">{count}</span>
                        </button>
                    );
                })}
            </div>

            {!loading && !error && (
                <div className="row g-3">
                    {items.length === 0 ? (
                        <p>No items available yet.</p>
                    ) : (items
                        .filter(item => selectedCategory === "all" || item.category === selectedCategory)
                        .slice()
                        .sort((a, b) => Number(isOwnedPermanently(a)) - Number(isOwnedPermanently(b)))
                        .map((item) => {
                            const ownedItem = getInventoryForItem(item._id);
                            const ownedQuantity = ownedItem?.quantity || 0;
                            const alreadyOwnsCosmetic =
                                item.itemType === "cosmetic" && ownedQuantity > 0;
                            const alreadyOwnsPet =
                                item.itemType === "pet" &&
                                ownedPets.some((p) => p.species === item.petSpecies);
                            const alreadyOwned =
                                alreadyOwnsCosmetic || alreadyOwnsPet;
                            const cannotAfford = currentPoints < item.cost;

                            return (
                                <div className="col-md-4" key={item._id}>
                                    <div className="shop-tile">
                                        <div className="shop-tile-image">
                                            {item.imageKey ? (
                                                <img
                                                    src={item.imageKey}
                                                    alt={item.name}
                                                    className="shop-tile-img"
                                                />
                                            ) : (
                                                item.name
                                            )}
                                        </div>
                                        <h5 className="shop-tile-name">{item.name}</h5>
                                        <p className="shop-tile-description">{item.description}</p>

                                        <div className="shop-tile-info">
                                            <div>
                                                <strong>Category:</strong> {item.category}
                                            </div>

                                            <div>
                                                <strong>Cost:</strong> {item.cost} pts
                                            </div>

                                            {ownedQuantity > 0 && (
                                                <div>
                                                    <strong>Owned:</strong>{" "}
                                                    {item.itemType === "cosmetic" ? "Yes" : ownedQuantity}
                                                </div>
                                            )}

                                            {item.itemType === "consumable" && (
                                                <div>
                                                    <strong>Effect:</strong> {item.effectType} +{item.effectValue}
                                                </div>
                                            )}

                                            <div>
                                                <strong>Unlock:</strong> Level {item.unlockLevel}
                                            </div>
                                        </div>

                                        <div className="shop-tile-actions">
                                            <button
                                                className="btn btn-primary mt-auto w-100"
                                                onClick={() => handleBuy(item._id)}
                                                disabled={buyingId !== null || cannotAfford || alreadyOwned}
                                            >
                                                {buyingId === item._id && (
                                                    <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true" />
                                                )}
                                                {alreadyOwned
                                                    ? "Owned"
                                                    : cannotAfford
                                                    ? "Not Enough Points"
                                                    : item.itemType === "pet" 
                                                    ? "Adopt"
                                                    : "Buy"}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            )}
        </div>
    );
}