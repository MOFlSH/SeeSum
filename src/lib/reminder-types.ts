export type ReminderStatus = "OPEN" | "DONE" | "IGNORED";

export type ReminderAssetOption = {
  id: string;
  name: string;
};

export type ReminderManagementRecord = {
  id: string;
  title: string;
  date: string;
  status: ReminderStatus;
  assetId: string | null;
  asset: ReminderAssetOption | null;
};
