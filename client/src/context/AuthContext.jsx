import { createContext, useContext, useState } from "react";

const AuthContext = createContext();

export function AuthProvider({ children }) {
    const [user, setUser] = useState(() => {
        const stored = localStorage.getItem("user");
        return stored ? JSON.parse(stored) : null;
    });

    const [token, setToken] = useState(() => {
        return localStorage.getItem("token");
    });

    const login = (userData, tokenData) => {
        setUser(userData);
        setToken(tokenData);

        localStorage.setItem("user", JSON.stringify(userData));
        localStorage.setItem("token", tokenData);
    };

    const logout = () => {
        setUser(null);
        setToken(null);

        localStorage.removeItem("user");
        localStorage.removeItem("token");
    };

    // Swaps the token without touching the stored user. Used when a credential
    // change retires the old token and the server hands back a fresh one, so
    // changing your own password does not sign you out of your own browser.
    const updateToken = (tokenData) => {
        if (!tokenData) return;

        setToken(tokenData);
        localStorage.setItem("token", tokenData);
    };

    const updateUser = (updatedFields) => {
        setUser((prevUser) => {
            const updatedUser = { ...prevUser, ...updatedFields };
            localStorage.setItem("user", JSON.stringify(updatedUser));
            return updatedUser;
        });
    };

    return (
        <AuthContext.Provider value={{ user, token, login, logout, updateUser, updateToken }}>
            {children}
        </AuthContext.Provider>
    );
}

export const useAuth = () => useContext(AuthContext);