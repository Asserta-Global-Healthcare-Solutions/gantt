import { sql } from 'drizzle-orm';
import type { AuthorizationSnapshot } from '@asserta/contracts';
import type { Database } from '../client.ts';
export type DatabaseAuthorizationSnapshot = AuthorizationSnapshot & {
  readonly taskProjects: readonly { readonly taskId: string; readonly projectId: string }[];
};
/** Una sentencia SELECT = una instantanea MVCC, tambien con READ COMMITTED o lector transaccional. */
export async function loadAuthorizationSnapshot(
  db: Pick<Database, 'execute'>,
  orgId: string,
  taskId?: string,
): Promise<DatabaseAuthorizationSnapshot> {
  const taskFilter = taskId === undefined ? sql`false` : sql`t.id = ${taskId}`;
  const result = await db.execute<{ snapshot: DatabaseAuthorizationSnapshot }>(sql`
    WITH scoped_projects AS (SELECT * FROM project WHERE org_id = ${orgId}),
         scoped_teams AS (SELECT * FROM team WHERE org_id = ${orgId})
    SELECT jsonb_build_object(
      'users', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',u.id,'orgId',u.org_id,'active',u.active) ORDER BY u.id),'[]'::jsonb) FROM "user" u WHERE u.org_id=${orgId}),
      'teams', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'orgId',t.org_id) ORDER BY t.id),'[]'::jsonb) FROM scoped_teams t),
      'projects', (SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'orgId',p.org_id,'teamId',p.team_id,'visibility',p.visibility,'status',p.status,'archivedAt',floor(extract(epoch FROM p.archived_at)*1000)::bigint) ORDER BY p.id),'[]'::jsonb) FROM scoped_projects p),
      'teamMembers', (SELECT coalesce(jsonb_agg(jsonb_build_object('teamId',m.team_id,'userId',m.user_id,'addedBy',m.added_by,'approvedBy',m.approved_by,'approvalStatus',m.approval_status) ORDER BY m.team_id,m.user_id),'[]'::jsonb) FROM team_member m WHERE m.team_id IN (SELECT id FROM scoped_teams)),
      'projectMembers', (SELECT coalesce(jsonb_agg(jsonb_build_object('projectId',m.project_id,'userId',m.user_id,'role',m.role) ORDER BY m.project_id,m.user_id),'[]'::jsonb) FROM project_member m WHERE m.project_id IN (SELECT id FROM scoped_projects)),
      'grants', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id',g.id,'principalType',g.principal_type,'principalId',g.principal_id,'capability',g.capability,
        'scopeType',g.scope_type,'scopeId',g.scope_id,'includesRestricted',g.includes_restricted,'delegable',g.delegable,
        'derivedFromGrantId',g.derived_from_grant_id,'origin',g.origin,'grantedBy',g.granted_by,'approvedBy',g.approved_by,
        'validFrom',floor(extract(epoch FROM g.valid_from)*1000)::bigint,'expiresAt',floor(extract(epoch FROM g.expires_at)*1000)::bigint,'revokedAt',floor(extract(epoch FROM g.revoked_at)*1000)::bigint
      ) ORDER BY g.id),'[]'::jsonb) FROM access_grant g WHERE
        (g.scope_type='org' AND g.scope_id=${orgId}) OR
        (g.scope_type='team' AND g.scope_id IN (SELECT id FROM scoped_teams)) OR
        (g.scope_type='project' AND g.scope_id IN (SELECT id FROM scoped_projects))),
      'taskProjects', (SELECT coalesce(jsonb_agg(jsonb_build_object('taskId',t.id,'projectId',t.project_id) ORDER BY t.id),'[]'::jsonb) FROM task t WHERE ${taskFilter} AND t.project_id IN (SELECT id FROM scoped_projects))
    ) AS snapshot
  `);
  const snapshot = result.rows[0]?.snapshot;
  if (!snapshot) throw new Error('Authorization snapshot unavailable');
  return snapshot;
}
