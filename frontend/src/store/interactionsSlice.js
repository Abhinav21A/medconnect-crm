import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "axios";
import { API } from "@/lib/api";

export const fetchInteractions = createAsyncThunk("interactions/fetch", async () => {
  const { data } = await axios.get(`${API}/interactions`);
  return data;
});

export const createInteraction = createAsyncThunk("interactions/create", async (payload) => {
  const { data } = await axios.post(`${API}/interactions`, payload);
  return data;
});

export const updateInteraction = createAsyncThunk("interactions/update", async ({ id, patch }) => {
  const { data } = await axios.patch(`${API}/interactions/${id}`, patch);
  return data;
});

export const deleteInteraction = createAsyncThunk("interactions/delete", async (id) => {
  await axios.delete(`${API}/interactions/${id}`);
  return id;
});

const initialState = {
  items: [],
  loading: false,
  editing: null,  // interaction id being edited
  draft: null,    // in-progress form data
};

const slice = createSlice({
  name: "interactions",
  initialState,
  reducers: {
    setDraft(state, action) { state.draft = action.payload; },
    patchDraft(state, action) { state.draft = { ...(state.draft || {}), ...action.payload }; },
    startEditing(state, action) {
      const row = state.items.find((i) => i.id === action.payload);
      state.editing = action.payload;
      state.draft = row ? { ...row } : null;
    },
    stopEditing(state) { state.editing = null; state.draft = null; },
  },
  extraReducers: (b) => {
    b.addCase(fetchInteractions.pending, (s) => { s.loading = true; })
     .addCase(fetchInteractions.fulfilled, (s, a) => { s.loading = false; s.items = a.payload; })
     .addCase(fetchInteractions.rejected, (s) => { s.loading = false; })
     .addCase(createInteraction.fulfilled, (s, a) => { s.items.unshift(a.payload); s.draft = null; s.editing = null; })
     .addCase(updateInteraction.fulfilled, (s, a) => {
       s.items = s.items.map((i) => (i.id === a.payload.id ? a.payload : i));
       s.draft = null; s.editing = null;
     })
     .addCase(deleteInteraction.fulfilled, (s, a) => {
       s.items = s.items.filter((i) => i.id !== a.payload);
     });
  },
});

export const { setDraft, patchDraft, startEditing, stopEditing } = slice.actions;
export default slice.reducer;
