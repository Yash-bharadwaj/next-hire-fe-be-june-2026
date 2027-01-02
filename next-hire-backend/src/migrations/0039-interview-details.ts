import { DataTypes } from "sequelize";
import { addColumnIfMissing, type Migration } from ".";

/**
 * Someone outside the team can hold an interview. An interview keeps its
 * questions and a summary, and has a task for whoever planned it. Only adds.
 */
export const interviewDetails: Migration = {
  id: "0039-interview-details",
  up: async () => {
    await addColumnIfMissing("interviews", "interviewer_email", { type: DataTypes.STRING, allowNull: true });
    await addColumnIfMissing("interviews", "interviewer_name", { type: DataTypes.STRING, allowNull: true });
    await addColumnIfMissing("interviews", "questions", { type: DataTypes.TEXT, allowNull: true });
    await addColumnIfMissing("interviews", "summary", { type: DataTypes.TEXT, allowNull: true });
    await addColumnIfMissing("tasks", "interview_id", {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: "interviews", key: "id" },
      onDelete: "CASCADE",
    });
  },
};
