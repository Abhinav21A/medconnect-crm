import { createSlice } from "@reduxjs/toolkit";

// Each message: { id, role: "user"|"assistant"|"tool", content, tool? }
const slice = createSlice({
  name: "chat",
  initialState: {
    sessionId: `s-${Math.random().toString(36).slice(2, 10)}`,
    messages: [],
    streaming: false,
  },
  reducers: {
    addMessage(state, action) { state.messages.push(action.payload); },
    setStreaming(state, action) { state.streaming = action.payload; },
    clear(state) { state.messages = []; },
  },
});

export const { addMessage, setStreaming, clear } = slice.actions;
export default slice.reducer;
