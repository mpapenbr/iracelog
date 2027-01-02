import {
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  FolderOpenOutlined,
  SearchOutlined,
} from "@ant-design/icons";
import { PredictExpertParam } from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_pb";
import {
  PredictParamContainer,
  PredictParamInputSchema,
  PredictService,
  StoreParamRequestSchema,
} from "@buf/mpapenbr_iracelog.bufbuild_es/iracelog/predict/v1/predict_service_pb";
import { create } from "@bufbuild/protobuf";
import { timestampDate } from "@bufbuild/protobuf/wkt";
import {
  Alert,
  Button,
  Checkbox,
  Flex,
  Form,
  FormInstance,
  Input,
  Modal,
  Space,
  Table,
  TableColumnsType,
  Tooltip,
  Typography,
} from "antd";
import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useClient } from "../../utils/useClient";
import { buildPlannerParam, PlannerValues, plannerValuesFromParam } from "./plannerRequest";
import { PlannerSettings } from "./plannerSettings";

export interface LoadedPlan {
  uuid: string;
  name: string;
  description: string;
  isPublic: boolean;
  isEditable: boolean;
}

interface PlanDetails {
  name: string;
  description?: string;
  isPublic: boolean;
}

interface PlanDialog {
  title: string;
  initial: Partial<PlanDetails>;
  param: PredictExpertParam;
  // the entry to overwrite, a new one is created without it
  uuid?: string;
  // whether the stored entry becomes the loaded one
  activate: boolean;
}

interface SavedPlansProps {
  form: FormInstance<PlannerValues>;
  settings: PlannerSettings;
  plan: LoadedPlan | undefined;
  loggedIn: boolean;
  onPlanChange: (plan: LoadedPlan | undefined) => void;
  onLoaded: (param: PredictExpertParam) => void;
}

const toPlan = (entry: PredictParamContainer): LoadedPlan => ({
  uuid: entry.uuid?.id ?? "",
  name: entry.name,
  description: entry.description,
  isPublic: entry.isPublic,
  isEditable: entry.isEditable,
});

const updatedMillis = (entry: PredictParamContainer) =>
  entry.actionStamp?.updatedAt ? timestampDate(entry.actionStamp.updatedAt).getTime() : 0;

export const SavedPlans: React.FC<SavedPlansProps> = ({
  form,
  settings,
  plan,
  loggedIn,
  onPlanChange,
  onLoaded,
}) => {
  const navigate = useNavigate();
  const client = useClient(PredictService);
  const [modal, contextHolder] = Modal.useModal();
  const [detailsForm] = Form.useForm<PlanDetails>();
  const [entries, setEntries] = useState<PredictParamContainer[]>([]);
  const [listing, setListing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [dialog, setDialog] = useState<PlanDialog>();
  const cancelList = useRef<(() => void) | undefined>(undefined);

  const refresh = () => {
    cancelList.current?.();
    setListing(true);
    const received: PredictParamContainer[] = [];
    let cancelled = false;
    const cancel = client.listStoredParams(
      {},
      (response) => {
        if (response.param) received.push(response.param);
      },
      (err) => {
        if (cancelled) return;
        setListing(false);
        if (err) setError(`Unable to list the saved plans: ${err.message}`);
        else setEntries(received);
      },
    );
    cancelList.current = () => {
      cancelled = true;
      cancel();
    };
  };

  useEffect(() => {
    refresh();
    return () => cancelList.current?.();
  }, []);

  const loadEntry = (uuid: string, onEntry: (entry: PredictParamContainer) => void) => {
    setError(undefined);
    setBusy(true);
    client.loadStoredParam({ uuid: { id: uuid } }, (err, response) => {
      setBusy(false);
      if (err) setError(`Unable to load the plan: ${err.message}`);
      else if (!response.param?.param) setError("Unable to load the plan: it has no data.");
      else onEntry(response.param);
    });
  };

  const load = (uuid: string) =>
    loadEntry(uuid, (entry) => {
      // replace each branch so that no previous input survives
      Object.entries(plannerValuesFromParam(entry.param!, settings)).forEach(([key, value]) =>
        form.setFieldValue(key as keyof PlannerValues, value),
      );
      onPlanChange(toPlan(entry));
      onLoaded(entry.param!);
      navigate("/plan/stint-planner");
    });

  const store = (
    uuid: string | undefined,
    details: PlanDetails,
    param: PredictExpertParam,
    activate: boolean,
  ) => {
    setError(undefined);
    setBusy(true);
    const request = create(StoreParamRequestSchema, {
      param: create(PredictParamInputSchema, {
        uuid: uuid ? { id: uuid } : undefined,
        name: details.name.trim(),
        description: details.description?.trim() ?? "",
        isPublic: details.isPublic,
        param,
      }),
    });

    client.storeParam(request, (err, response) => {
      setBusy(false);
      if (err) {
        setError(`Unable to save the plan: ${err.message}`);
        return;
      }
      setDialog(undefined);
      if (activate && response.param) onPlanChange(toPlan(response.param));
      refresh();
    });
  };

  const openDialog = (next: PlanDialog) => {
    setError(undefined);
    detailsForm.resetFields();
    detailsForm.setFieldsValue(next.initial);
    setDialog(next);
  };

  const save = (saveAs: boolean) => {
    setError(undefined);
    let param: PredictExpertParam;
    try {
      param = buildPlannerParam(form.getFieldsValue(true), settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to prepare the plan.");
      return;
    }
    if (!saveAs && plan?.uuid) {
      store(plan.uuid, plan, param, true);
    } else {
      openDialog({
        title: "Save plan as",
        initial: { description: plan?.description, isPublic: false },
        param,
        activate: true,
      });
    }
  };

  const copy = (uuid: string) =>
    loadEntry(uuid, (entry) =>
      openDialog({
        title: `Copy "${entry.name}"`,
        initial: { description: entry.description, isPublic: false },
        param: entry.param!,
        activate: false,
      }),
    );

  const edit = (uuid: string) =>
    loadEntry(uuid, (entry) =>
      openDialog({
        title: `Edit "${entry.name}"`,
        initial: {
          name: entry.name,
          description: entry.description,
          isPublic: entry.isPublic,
        },
        param: entry.param!,
        uuid,
        activate: plan?.uuid === uuid,
      }),
    );

  const remove = (entry: PredictParamContainer) => {
    const uuid = entry.uuid?.id ?? "";
    modal.confirm({
      title: "Delete plan",
      icon: <ExclamationCircleOutlined />,
      content: `Are you sure you want to delete "${entry.name}"? This action cannot be undone.`,
      okText: "Delete",
      okType: "danger",
      onOk: () => {
        setError(undefined);
        return new Promise<void>((resolve) => {
          client.deleteStoredParam({ uuid: { id: uuid } }, (err) => {
            if (err) {
              setError(`Unable to delete the plan: ${err.message}`);
            } else {
              if (plan?.uuid === uuid) onPlanChange(undefined);
              refresh();
            }
            resolve();
          });
        });
      },
    });
  };

  const columns: TableColumnsType<PredictParamContainer> = [
    {
      title: "Name",
      dataIndex: "name",
      width: loggedIn ? "19%" : "25%",
      sorter: (a, b) => a.name.localeCompare(b.name),
      filterIcon: (filtered) => (
        <SearchOutlined
          aria-label="Filter by name"
          style={{ color: filtered ? "#1677ff" : undefined }}
        />
      ),
      filterDropdown: ({ selectedKeys, setSelectedKeys, confirm, clearFilters }) => (
        <Space.Compact style={{ padding: 8 }}>
          <Input
            autoFocus
            allowClear
            aria-label="Name filter"
            placeholder="Filter by name"
            value={selectedKeys[0] as string}
            onChange={(event) => {
              const text = event.target.value;
              if (text) setSelectedKeys([text]);
              else clearFilters?.();
              confirm({ closeDropdown: false });
            }}
            onPressEnter={() => confirm()}
          />
        </Space.Compact>
      ),
      onFilter: (text, entry) =>
        entry.name.toLocaleLowerCase().includes(String(text).toLocaleLowerCase()),
    },
    { title: "Description", dataIndex: "description", width: loggedIn ? "23%" : "38%" },
    ...(loggedIn
      ? [
          {
            title: "Public",
            dataIndex: "isPublic",
            width: "7%",
            render: (isPublic: boolean) => (isPublic ? "Yes" : "No"),
          },
          {
            title: "Owner",
            dataIndex: "owner",
            width: "14%",
            render: (owner: string) => owner || "-",
          },
        ]
      : []),
    {
      title: "Updated at",
      key: "updatedAt",
      width: loggedIn ? "17%" : "23%",
      defaultSortOrder: "descend",
      sorter: (a, b) => updatedMillis(a) - updatedMillis(b),
      render: (_, entry) =>
        entry.actionStamp?.updatedAt
          ? timestampDate(entry.actionStamp.updatedAt).toLocaleString()
          : "-",
    },
    {
      title: "Actions",
      key: "actions",
      width: loggedIn ? "20%" : "14%",
      render: (_, entry) => (
        <Space size={0}>
          {[
            {
              label: "Open",
              icon: <FolderOpenOutlined />,
              run: () => load(entry.uuid?.id ?? ""),
            },
            ...(loggedIn
              ? [
                  {
                    label: "Edit",
                    icon: <EditOutlined />,
                    run: () => edit(entry.uuid?.id ?? ""),
                    disabled: !entry.isEditable,
                  },
                  {
                    label: "Copy",
                    icon: <CopyOutlined />,
                    run: () => copy(entry.uuid?.id ?? ""),
                  },
                  {
                    label: "Delete",
                    icon: <DeleteOutlined />,
                    run: () => remove(entry),
                    disabled: !entry.isEditable,
                  },
                ]
              : []),
          ].map(({ label, icon, run, disabled }) => (
            <Tooltip key={label} title={label}>
              <Button
                type="text"
                icon={icon}
                aria-label={`${label} ${entry.name}`}
                danger={label === "Delete"}
                disabled={busy || disabled}
                onClick={run}
              />
            </Tooltip>
          ))}
        </Space>
      ),
    },
  ];

  return (
    <div style={{ width: "100%", minWidth: 0 }}>
      {contextHolder}
      <Typography.Title level={3}>Saved plans</Typography.Title>
      {error && !dialog && <Alert type="error" showIcon title={error} />}
      <Flex
        gap="middle"
        align="center"
        justify="space-between"
        wrap
        style={{ margin: "16px 0" }}
        role="group"
        aria-label="Current plan"
      >
        <div>
          <Typography.Text strong>{plan?.name ?? "Unsaved plan"}</Typography.Text>
          {plan?.description && (
            <div>
              <Typography.Text type="secondary">{plan.description}</Typography.Text>
            </div>
          )}
        </div>
        {loggedIn && (
          <Space>
            <Button
              type="primary"
              disabled={busy || (plan !== undefined && !plan.isEditable)}
              onClick={() => save(false)}
            >
              Save
            </Button>
            <Button disabled={busy} onClick={() => save(true)}>
              Save As
            </Button>
          </Space>
        )}
      </Flex>
      <Table<PredictParamContainer>
        size="small"
        rowKey={(entry) => entry.uuid?.id ?? entry.name}
        loading={listing}
        dataSource={entries}
        pagination={{ defaultPageSize: 50, showSizeChanger: true }}
        tableLayout="fixed"
        columns={columns}
      />
      <Modal
        title={dialog?.title}
        open={dialog !== undefined}
        okText="OK"
        confirmLoading={busy}
        onOk={() => detailsForm.submit()}
        onCancel={() => {
          setDialog(undefined);
          setError(undefined);
        }}
        forceRender
      >
        {error && <Alert type="error" showIcon title={error} />}
        <Form
          form={detailsForm}
          layout="vertical"
          onFinish={(details) => {
            if (dialog) store(dialog.uuid, details, dialog.param, dialog.activate);
          }}
        >
          <Form.Item
            name="name"
            label="Name"
            rules={[{ required: true, whitespace: true, message: "Please enter a name." }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="isPublic" valuePropName="checked">
            <Checkbox>Public</Checkbox>
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
};
