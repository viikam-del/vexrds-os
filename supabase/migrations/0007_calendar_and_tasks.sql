-- Migration 0007: Central Calendar, Multi-Employee Invites, and Universal Tasks

CREATE TABLE public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category_code TEXT NOT NULL DEFAULT 'sales_meeting',
  module_source TEXT NOT NULL DEFAULT 'calendar' CHECK (
    module_source IN ('calendar', 'crm', 'service', 'tasks', 'internal')
  ),
  description TEXT,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  opportunity_id UUID,
  service_ticket_id UUID,
  service_visit_id UUID,
  location_text TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL,
  primary_employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  reminder_minutes INT DEFAULT 30,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (
    status IN ('scheduled', 'completed', 'cancelled', 'rescheduled')
  ),
  conflict_override_reason TEXT,
  conflict_overridden_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ,
  CONSTRAINT chk_calendar_event_window CHECK (end_at > start_at)
);

CREATE INDEX idx_calendar_events_range ON public.calendar_events(company_id, start_at, end_at)
  WHERE deleted_at IS NULL AND status <> 'cancelled';
CREATE INDEX idx_calendar_events_primary_emp ON public.calendar_events(primary_employee_id, start_at)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_calendar_events_customer ON public.calendar_events(customer_id)
  WHERE customer_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_calendar_events_overridden_by ON public.calendar_events(conflict_overridden_by)
  WHERE conflict_overridden_by IS NOT NULL;
CREATE INDEX idx_calendar_events_created_by ON public.calendar_events(created_by);
CREATE INDEX idx_calendar_events_updated_by ON public.calendar_events(updated_by);

CREATE TRIGGER trg_calendar_events_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.event_participants (
  event_id UUID NOT NULL REFERENCES public.calendar_events(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  role_type TEXT NOT NULL DEFAULT 'supporting' CHECK (role_type IN ('primary', 'supporting')),
  invite_status TEXT NOT NULL DEFAULT 'pending' CHECK (
    invite_status IN ('pending', 'accepted', 'declined', 'suggested_reschedule')
  ),
  suggested_start_at TIMESTAMPTZ,
  suggested_end_at TIMESTAMPTZ,
  response_note TEXT,
  responded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (event_id, employee_id)
);

CREATE INDEX idx_event_participants_emp ON public.event_participants(employee_id, invite_status);

CREATE TABLE public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  owner_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
  due_at TIMESTAMPTZ,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'todo' CHECK (
    status IN ('todo', 'in_progress', 'blocked', 'done', 'cancelled')
  ),
  entity_type TEXT NOT NULL DEFAULT 'internal' CHECK (
    entity_type IN ('customer', 'lead', 'opportunity', 'ticket', 'machine', 'internal')
  ),
  entity_id UUID,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.employees(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_tasks_company_status_due ON public.tasks(company_id, status, due_at)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_owner ON public.tasks(owner_id, status, due_at)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_tasks_entity ON public.tasks(company_id, entity_type, entity_id)
  WHERE entity_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_tasks_customer ON public.tasks(customer_id)
  WHERE customer_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX idx_tasks_created_by ON public.tasks(created_by);
CREATE INDEX idx_tasks_updated_by ON public.tasks(updated_by);

CREATE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.task_supporters (
  task_id UUID NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (task_id, employee_id)
);

CREATE INDEX idx_task_supporters_emp ON public.task_supporters(employee_id);

-- =============================================================================
-- Row-Level Security
-- =============================================================================

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_supporters ENABLE ROW LEVEL SECURITY;

-- calendar_events
CREATE POLICY "calendar_events_select_permitted" ON public.calendar_events
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND private.has_permission('calendar', 'view')
  );

CREATE POLICY "calendar_events_insert_permitted" ON public.calendar_events
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('calendar', 'create')
  );

CREATE POLICY "calendar_events_update_permitted" ON public.calendar_events
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('calendar', 'edit')
      OR primary_employee_id = private.current_employee_id()
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('calendar', 'edit')
      OR primary_employee_id = private.current_employee_id()
    )
  );

-- event_participants
CREATE POLICY "event_participants_select_company" ON public.event_participants
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.calendar_events ce
    WHERE ce.id = event_id AND ce.company_id = private.current_company_id() AND ce.deleted_at IS NULL
  ));

CREATE POLICY "event_participants_insert_permitted" ON public.event_participants
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('calendar', 'create')
    AND EXISTS (
      SELECT 1 FROM public.calendar_events ce
      WHERE ce.id = event_id AND ce.company_id = private.current_company_id()
    )
  );

CREATE POLICY "event_participants_update_self_or_editor" ON public.event_participants
  FOR UPDATE TO authenticated
  USING (
    (employee_id = private.current_employee_id() OR private.has_permission('calendar', 'edit'))
    AND EXISTS (
      SELECT 1 FROM public.calendar_events ce
      WHERE ce.id = event_id AND ce.company_id = private.current_company_id()
    )
  )
  WITH CHECK (
    (employee_id = private.current_employee_id() OR private.has_permission('calendar', 'edit'))
    AND EXISTS (
      SELECT 1 FROM public.calendar_events ce
      WHERE ce.id = event_id AND ce.company_id = private.current_company_id()
    )
  );

CREATE POLICY "event_participants_delete_editor" ON public.event_participants
  FOR DELETE TO authenticated
  USING (
    private.has_permission('calendar', 'edit')
    AND EXISTS (
      SELECT 1 FROM public.calendar_events ce
      WHERE ce.id = event_id AND ce.company_id = private.current_company_id()
    )
  );

-- tasks
CREATE POLICY "tasks_select_permitted" ON public.tasks
  FOR SELECT TO authenticated
  USING (
    company_id = private.current_company_id()
    AND deleted_at IS NULL
    AND private.has_permission('tasks', 'view')
  );

CREATE POLICY "tasks_insert_permitted" ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK (
    company_id = private.current_company_id()
    AND private.has_permission('tasks', 'create')
  );

CREATE POLICY "tasks_update_permitted" ON public.tasks
  FOR UPDATE TO authenticated
  USING (
    company_id = private.current_company_id()
    AND (
      private.has_permission('tasks', 'edit')
      OR owner_id = private.current_employee_id()
    )
  )
  WITH CHECK (
    company_id = private.current_company_id()
    AND (
      private.has_permission('tasks', 'edit')
      OR owner_id = private.current_employee_id()
    )
  );

-- task_supporters
CREATE POLICY "task_supporters_select_company" ON public.task_supporters
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.tasks t
    WHERE t.id = task_id AND t.company_id = private.current_company_id() AND t.deleted_at IS NULL
  ));

CREATE POLICY "task_supporters_insert_permitted" ON public.task_supporters
  FOR INSERT TO authenticated
  WITH CHECK (
    private.has_permission('tasks', 'create')
    AND EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id AND t.company_id = private.current_company_id()
    )
  );

CREATE POLICY "task_supporters_delete_editor" ON public.task_supporters
  FOR DELETE TO authenticated
  USING (
    private.has_permission('tasks', 'edit')
    AND EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id AND t.company_id = private.current_company_id()
    )
  );
