import { Response } from "express";
import { col, fn, Op, where } from "sequelize";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { ownCandidate } from "../utils/ownCandidate";
import { CandidateSkill, sequelize } from "../models";
import { AuthRequest } from "../middleware/auth";

/** Names are kept as typed, so "react" has to be recognised as the "React" already there. */
const assertNewSkill = async (candidate_id: string, name: string, ownId?: string) => {
  const existing = await CandidateSkill.findOne({
    where: {
      candidate_id,
      ...(ownId && { id: { [Op.ne]: ownId } }),
      [Op.and]: [where(fn("LOWER", col("skill_name")), name.trim().toLowerCase())],
    },
  });
  if (existing) throw createError(`${existing.skill_name} is already on your profile`, 400);
};

// Get all skills for a candidate
export const getSkills = asyncHandler(async (req: AuthRequest, res: Response) => {
  const candidate = await ownCandidate(req);

  const skills = await CandidateSkill.findAll({
    where: { candidate_id: candidate.id },
    order: [
      ["is_primary", "DESC"], // Primary skills first
      ["category", "ASC"],
      ["skill_name", "ASC"],
    ],
  });

  // Group skills by category
  const skillsByCategory = skills.reduce<Record<string, CandidateSkill[]>>((acc, skill) => {
    if (!acc[skill.category]) {
      acc[skill.category] = [];
    }
    acc[skill.category].push(skill);
    return acc;
  }, {});

  res.json({
    success: true,
    data: {
      skills,
      skillsByCategory,
    },
  });
});

// Create new skill
export const createSkill = asyncHandler(async (req: AuthRequest, res: Response) => {
  const candidate = await ownCandidate(req);

  const { skill_name, category, proficiency_level, years_of_experience, is_primary } = req.body;

  await assertNewSkill(candidate.id, skill_name);

  const skill = await CandidateSkill.create({
    candidate_id: candidate.id,
    skill_name: skill_name.trim(),
    category: category || "technical",
    proficiency_level: proficiency_level || "intermediate",
    years_of_experience,
    is_primary: is_primary || false,
  });

  res.status(201).json({
    success: true,
    data: { skill },
    message: "Skill added successfully",
  });
});

// Update skill
export const updateSkill = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const skill = await CandidateSkill.findByPk(id);
  if (!skill) {
    throw createError("Skill not found", 404);
  }

  const { skill_name, category, proficiency_level, years_of_experience, is_primary } = req.body;

  if (skill_name) await assertNewSkill(skill.candidate_id, skill_name, skill.id);

  await skill.update({
    skill_name: skill_name ? skill_name.trim() : skill.skill_name,
    category: category || skill.category,
    proficiency_level: proficiency_level || skill.proficiency_level,
    years_of_experience: years_of_experience !== undefined ? years_of_experience : skill.years_of_experience,
    is_primary: is_primary !== undefined ? is_primary : skill.is_primary,
  });

  res.json({
    success: true,
    data: { skill },
    message: "Skill updated successfully",
  });
});

// Delete skill
export const deleteSkill = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const skill = await CandidateSkill.findByPk(id);
  if (!skill) {
    throw createError("Skill not found", 404);
  }

  await skill.destroy();

  res.json({
    success: true,
    message: "Skill deleted successfully",
  });
});

// Bulk update skills (for migrating from old simple skills array)
export const bulkUpdateSkills = asyncHandler(async (req: AuthRequest, res: Response) => {
  const candidate = await ownCandidate(req);

  const { skills } = req.body; // Array of skill objects

  if (!Array.isArray(skills)) {
    throw createError("Skills must be an array", 400);
  }

  // Replaced together, so a bad entry can't leave the profile without skills.
  const createdSkills = await sequelize.transaction(async (transaction) => {
    await CandidateSkill.destroy({ where: { candidate_id: candidate.id }, transaction });
    return CandidateSkill.bulkCreate(
      skills.map((skill) => ({
        candidate_id: candidate.id,
        skill_name: skill.skill_name || skill.name,
        category: skill.category || "technical",
        proficiency_level: skill.proficiency_level || "intermediate",
        years_of_experience: skill.years_of_experience,
        is_primary: skill.is_primary || false,
      })),
      { transaction, validate: true },
    );
  });

  res.json({
    success: true,
    data: { skills: createdSkills },
    message: "Skills updated successfully",
  });
});
