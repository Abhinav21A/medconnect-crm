import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axios from "axios";
import { API } from "@/lib/api";

export const fetchCatalog = createAsyncThunk("catalog/fetch", async () => {
  const [m, s] = await Promise.all([
    axios.get(`${API}/materials`),
    axios.get(`${API}/samples`),
  ]);
  return { materials: m.data, samples: s.data };
});

const slice = createSlice({
  name: "catalog",
  initialState: { materials: [], samples: [], loading: false },
  reducers: {},
  extraReducers: (b) => {
    b.addCase(fetchCatalog.fulfilled, (s, a) => {
      s.materials = a.payload.materials;
      s.samples = a.payload.samples;
      s.loading = false;
    });
  },
});

export default slice.reducer;
