import { createContext, useContext } from "react";

export const PASSWORD_KEY = "transcriber.password";
export const PasswordContext = createContext("");
export const usePassword = () => useContext(PasswordContext);
