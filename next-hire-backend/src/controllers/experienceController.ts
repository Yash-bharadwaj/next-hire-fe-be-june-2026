import { Response } from "express";
import { asyncHandler, createError } from "../middleware/errorHandler";
import { ownCandidate } from "../utils/ownCandidate";
import { Experience } from "../models";
import { AuthRequest } from "../middleware/auth";

// Get all experiences for a candidate
export const getExperiences = asyncHandler(async (req: AuthRequest, res: Response) => {
  const candidate = await ownCandidate(req);

  const experiences = await Experience.findAll({
    where: { candidate_id: candidate.id },
    order: [["start_date", "DESC"]], // Most recent first
  });

  res.json({
    success: true,
    data: { experiences },
  });
});

// Create new experience
export const createExperience = asyncHandler(async (req: AuthRequest, res: Response) => {
  const candidate = await ownCandidate(req);

  const {
    job_title,
    company_name,
    location,
    start_date,
    end_date,
    is_current,
    description,
    achievements,
    technologies,
  } = req.body;

  // If this is current job, set end_date to null and update any other current jobs
  if (is_current) {
    await Experience.update({ is_current: false }, { where: { candidate_id: candidate.id, is_current: true } });
  }

  const experience = await Experience.create({
    candidate_id: candidate.id,
    job_title,
    company_name,
    location,
    start_date: new Date(start_date),
    end_date: end_date && !is_current ? new Date(end_date) : undefined,
    is_current: is_current || false,
    description,
    achievements: achievements || [],
    technologies: technologies || [],
  });

  res.status(201).json({
    success: true,
    data: { experience },
    message: "Experience added successfully",
  });
});

// Update experience
export const updateExperience = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const experience = await Experience.findByPk(id);
  if (!experience) {
    throw createError("Experience not found", 404);
  }

  const {
    job_title,
    company_name,
    location,
    start_date,
    end_date,
    is_current,
    description,
    achievements,
    technologies,
  } = req.body;

  // If this is being set as current job, update any other current jobs
  if (is_current && !experience.is_current) {
    await Experience.update(
      { is_current: false },
      { where: { candidate_id: experience.candidate_id, is_current: true } },
    );
  }

  await experience.update({
    job_title: job_title || experience.job_title,
    company_name: company_name || experience.company_name,
    location: location !== undefined ? location : experience.location,
    start_date: start_date ? new Date(start_date) : experience.start_date,
    end_date: is_current ? null : end_date === undefined ? experience.end_date : end_date && new Date(end_date),
    is_current: is_current !== undefined ? is_current : experience.is_current,
    description: description !== undefined ? description : experience.description,
    achievements: achievements !== undefined ? achievements : experience.achievements,
    technologies: technologies !== undefined ? technologies : experience.technologies,
  });

  res.json({
    success: true,
    data: { experience },
    message: "Experience updated successfully",
  });
});

// Delete experience
export const deleteExperience = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const experience = await Experience.findByPk(id);
  if (!experience) {
    throw createError("Experience not found", 404);
  }

  await experience.destroy();

  res.json({
    success: true,
    message: "Experience deleted successfully",
  });
});
