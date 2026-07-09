import React from "react";
import { Provider } from "react-redux";
import { store } from "@/store";
import { Toaster } from "@/components/ui/sonner";
import LogInteractionScreen from "@/pages/LogInteractionScreen";

export default function App() {
  return (
    <Provider store={store}>
      <LogInteractionScreen />
      <Toaster position="top-right" richColors />
    </Provider>
  );
}
