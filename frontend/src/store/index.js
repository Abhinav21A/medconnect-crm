import { configureStore } from "@reduxjs/toolkit";
import hcpsReducer from "./hcpsSlice";
import interactionsReducer from "./interactionsSlice";
import catalogReducer from "./catalogSlice";
import chatReducer from "./chatSlice";

export const store = configureStore({
  reducer: {
    hcps: hcpsReducer,
    interactions: interactionsReducer,
    catalog: catalogReducer,
    chat: chatReducer,
  },
});
