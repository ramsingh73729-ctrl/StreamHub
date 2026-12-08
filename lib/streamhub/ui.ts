import {create} from 'zustand';
import type {Category} from './data';
export const useFeedUI=create<{category:Category;setCategory:(category:Category)=>void}>(set=>({category:'All',setCategory:category=>set({category})}));
