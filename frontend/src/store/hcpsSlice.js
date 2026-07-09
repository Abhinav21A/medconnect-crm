import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "axios";
import { API } from "@/lib/api";

export const fetchHcps = createAsyncThunk("hcps/fetch", async () => {
  const { data } = await axios.get(`${API}/hcps`);
  return data;
});

const slice = createSlice({
  name: "hcps",
  initialState: { items: [], loading: false },
  reducers: {},
  extraReducers: (b) => {
    b.addCase(fetchHcps.pending, (s) => { s.loading = true; })
     .addCase(fetchHcps.fulfilled, (s, a) => { s.loading = false; s.items = a.payload; })
     .addCase(fetchHcps.rejected, (s) => { s.loading = false; });
  },
});

export default slice.reducer;
