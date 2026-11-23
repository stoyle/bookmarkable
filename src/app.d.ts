/// <reference types="vite/client" />

import type { Account } from "./lib/server/accounts.ts";

declare global {
  namespace App {
    interface Locals {
      account?: Account;
      developmentRole?: Account["role"];
    }
  }
}

export {};
